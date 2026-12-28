//! WebSocket hub: live presence, global chat and room broadcasts.

use crate::model::{ChatMessage, User};
use crate::{bearer, now, online_counts, refresh_room, AppState};
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Query, State,
    },
    http::HeaderMap,
    response::Response,
};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Duration;

pub async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Query(q): Query<HashMap<String, String>>,
    headers: HeaderMap,
) -> Response {
    let token = q.get("token").cloned().or_else(|| bearer(&headers));
    let user = token.and_then(|t| {
        state.read(|st| st.tokens.get(&t).and_then(|uid| st.users.get(uid).cloned()))
    });
    ws.on_upgrade(move |socket| handle_socket(socket, state, user))
}

fn presence_payload(state: &AppState) -> Value {
    let at = now();
    state.read(|st| {
        let (real, arch) = online_counts(st, at);
        let explorers: Vec<Value> = st
            .online
            .iter()
            .filter(|(uid, &ts)| at - ts <= 180 && st.users.get(*uid).map(|u| !u.simulated).unwrap_or(false))
            .filter_map(|(uid, _)| st.users.get(uid))
            .map(|u| json!({"id": u.id, "name": u.display_name, "title": u.title}))
            .collect();
        json!({"type": "presence", "online": real + arch, "online_real": real, "online_archivists": arch, "explorers": explorers})
    })
}

async fn handle_socket(socket: WebSocket, state: AppState, user: Option<User>) {
    let mut rx = state.subscribe();
    let (mut sender, mut receiver) = socket.split();
    let uid = user.as_ref().map(|u| u.id.clone());
    let at = now();
    if let Some(uid) = &uid {
        state.write(|st| {
            st.online.insert(uid.clone(), at);
            if let Some(u) = st.users.get_mut(uid) {
                u.last_seen = at;
            }
        });
    }
    state.broadcast(presence_payload(&state));

    // Hello payload
    let hello = state.read(|st| {
        let at = now();
        let ids: Vec<String> = st.rooms.keys().cloned().collect();
        let mut rooms: Vec<Value> = Vec::new();
        for id in ids {
            if let Some(r) = st.rooms.get(&id) {
                let mut rr = r.clone();
                refresh_room(&mut rr, at);
                rooms.push(json!({"id": rr.id, "name": rr.name, "code": rr.code, "puzzle_id": rr.puzzle_id, "status": rr.status, "member_count": rr.members.len(), "host_name": rr.host_name}));
            }
        }
        let chat: Vec<&ChatMessage> = st.chat.iter().rev().take(30).collect::<Vec<_>>().into_iter().rev().collect();
        json!({"type": "hello", "server_time": at, "rooms": rooms, "chat": chat, "you": user.as_ref().map(|u| json!({"id": u.id, "name": u.display_name, "title": u.title}))})
    });
    if sender.send(Message::Text(hello.to_string().into())).await.is_err() {
        return;
    }

    let mut ticker = tokio::time::interval(Duration::from_secs(25));
    ticker.tick().await;
    loop {
        tokio::select! {
            ev = rx.recv() => {
                match ev {
                    Ok(v) => {
                        if sender.send(Message::Text(v.to_string().into())).await.is_err() {
                            break;
                        }
                    }
                    Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(_) => break,
                }
            }
            incoming = receiver.next() => {
                match incoming {
                    Some(Ok(Message::Text(text))) => {
                        let Ok(v) = serde_json::from_str::<Value>(&text) else { continue };
                        match v.get("type").and_then(|t| t.as_str()).unwrap_or("") {
                            "chat" => {
                                let Some(u) = &user else {
                                    let _ = sender.send(Message::Text(json!({"type":"error","error":"Masuk terlebih dahulu untuk mengirim pesan."}).to_string().into())).await;
                                    continue;
                                };
                                let body = v.get("body").and_then(|b| b.as_str()).unwrap_or("").trim().chars().take(500).collect::<String>();
                                if body.is_empty() { continue; }
                                let at = now();
                                let msg = state.write(|st| {
                                    let id = st.next_id("chat");
                                    let m = ChatMessage { id, user_id: u.id.clone(), name: u.display_name.clone(), title: u.title.clone(), body, at, simulated: false };
                                    st.chat.push(m.clone());
                                    if st.chat.len() > 120 {
                                        let excess = st.chat.len() - 120;
                                        st.chat.drain(0..excess);
                                    }
                                    m
                                });
                                state.broadcast(json!({"type": "chat", "message": msg}));
                            }
                            "ping" => {
                                let _ = sender.send(Message::Text(json!({"type":"pong","t": now()}).to_string().into())).await;
                            }
                            "rooms" => {
                                let rooms = state.write(|st| {
                                    let at = now();
                                    let ids: Vec<String> = st.rooms.keys().cloned().collect();
                                    for id in ids {
                                        if let Some(r) = st.rooms.get_mut(&id) { refresh_room(r, at); }
                                    }
                                    st.rooms.values().map(|r| json!({"id": r.id, "name": r.name, "code": r.code, "puzzle_id": r.puzzle_id, "status": r.status, "member_count": r.members.len(), "host_name": r.host_name})).collect::<Vec<_>>()
                                });
                                let _ = sender.send(Message::Text(json!({"type":"rooms","rooms":rooms}).to_string().into())).await;
                            }
                            _ => {}
                        }
                    }
                    Some(Ok(Message::Ping(p))) => {
                        let _ = sender.send(Message::Pong(p)).await;
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    _ => {}
                }
            }
            _ = ticker.tick() => {
                if let Some(uid) = &uid {
                    state.write(|st| {
                        st.online.insert(uid.clone(), now());
                    });
                }
                if sender.send(Message::Text(json!({"type":"tick","t": now()}).to_string().into())).await.is_err() {
                    break;
                }
            }
        }
    }
    if let Some(uid) = &uid {
        state.write(|st| {
            st.online.remove(uid);
        });
    }
    state.broadcast(presence_payload(&state));
}
