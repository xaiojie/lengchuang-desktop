use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::oneshot;

#[derive(Default)]
pub struct ActiveStreams(pub Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatStreamArgs {
    pub stream_id: String,
    pub base_url: String,
    pub api_key: String,
    pub payload_json: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ChatStreamChunkEvent {
    pub stream_id: String,
    pub kind: String, // "data" | "done" | "error"
    pub data: String,
}

#[tauri::command]
pub async fn chat_stream_start(
    app: AppHandle,
    streams: State<'_, ActiveStreams>,
    args: ChatStreamArgs,
) -> Result<(), String> {
    let stream_id = args.stream_id.clone();
    let url = format!("{}/chat/completions", args.base_url.trim_end_matches('/'));
    let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();

    {
        let mut guard = streams.0.lock().map_err(|_| "流状态锁异常".to_string())?;
        guard.insert(stream_id.clone(), cancel_tx);
    }

    let map_clone = streams.0.clone();
    tokio::spawn(async move {
        let prefer_direct = crate::commands_prism::is_prism_direct_host(&url);
        let build_client = |direct: bool| {
            let mut b = reqwest::Client::builder().connect_timeout(Duration::from_secs(20));
            if direct {
                b = b.no_proxy();
            }
            b.build()
        };

        let client = match build_client(prefer_direct) {
            Ok(c) => c,
            Err(e) => {
                let _ = app.emit(
                    "chat-stream-event",
                    ChatStreamChunkEvent {
                        stream_id: stream_id.clone(),
                        kind: "error".into(),
                        data: format!("创建请求客户端失败: {e}"),
                    },
                );
                let _ = map_clone.lock().map(|mut g| g.remove(&stream_id));
                return;
            }
        };

        let first_attempt = client
            .post(&url)
            .header("Authorization", format!("Bearer {}", args.api_key.trim()))
            .header("Content-Type", "application/json")
            .header("Accept", "text/event-stream")
            .body(args.payload_json.clone())
            .send()
            .await;

        let resp = match first_attempt {
            Ok(r) => r,
            Err(primary_err) if prefer_direct => {
                match build_client(false) {
                    Ok(proxy_client) => match proxy_client
                        .post(&url)
                        .header("Authorization", format!("Bearer {}", args.api_key.trim()))
                        .header("Content-Type", "application/json")
                        .header("Accept", "text/event-stream")
                        .body(args.payload_json)
                        .send()
                        .await
                    {
                        Ok(r) => r,
                        Err(_) => {
                            let _ = app.emit(
                                "chat-stream-event",
                                ChatStreamChunkEvent {
                                    stream_id: stream_id.clone(),
                                    kind: "error".into(),
                                    data: format!("连接模型网关失败: {primary_err}"),
                                },
                            );
                            let _ = map_clone.lock().map(|mut g| g.remove(&stream_id));
                            return;
                        }
                    },
                    Err(_) => {
                        let _ = app.emit(
                            "chat-stream-event",
                            ChatStreamChunkEvent {
                                stream_id: stream_id.clone(),
                                kind: "error".into(),
                                data: format!("连接模型网关失败: {primary_err}"),
                            },
                        );
                        let _ = map_clone.lock().map(|mut g| g.remove(&stream_id));
                        return;
                    }
                }
            }
            Err(e) => {
                let _ = app.emit(
                    "chat-stream-event",
                    ChatStreamChunkEvent {
                        stream_id: stream_id.clone(),
                        kind: "error".into(),
                        data: format!("连接模型网关失败: {e}"),
                    },
                );
                let _ = map_clone.lock().map(|mut g| g.remove(&stream_id));
                return;
            }
        };

        if !resp.status().is_success() {
            let status = resp.status().as_u16();
            let err_body = resp.text().await.unwrap_or_default();
            let _ = app.emit(
                "chat-stream-event",
                ChatStreamChunkEvent {
                    stream_id: stream_id.clone(),
                    kind: "error".into(),
                    data: format!("HTTP {status}: {err_body}"),
                },
            );
            let _ = map_clone.lock().map(|mut g| g.remove(&stream_id));
            return;
        }

        let mut byte_stream = resp.bytes_stream();
        let mut buffer = String::new();

        loop {
            tokio::select! {
                _ = &mut cancel_rx => {
                    let _ = app.emit("chat-stream-event", ChatStreamChunkEvent {
                        stream_id: stream_id.clone(),
                        kind: "done".into(),
                        data: "aborted".into(),
                    });
                    break;
                }
                next_item = byte_stream.next() => {
                    match next_item {
                        Some(Ok(bytes)) => {
                            buffer.push_str(&String::from_utf8_lossy(&bytes));
                            while let Some(pos) = buffer.find('\n') {
                                let line = buffer[..pos].trim_end_matches('\r').to_string();
                                buffer = buffer[pos + 1..].to_string();
                                if let Some(payload) = line.strip_prefix("data:") {
                                    let trimmed = payload.trim();
                                    if trimmed == "[DONE]" {
                                        let _ = app.emit("chat-stream-event", ChatStreamChunkEvent {
                                            stream_id: stream_id.clone(),
                                            kind: "done".into(),
                                            data: "ok".into(),
                                        });
                                        let _ = map_clone.lock().map(|mut g| g.remove(&stream_id));
                                        return;
                                    }
                                    if !trimmed.is_empty() {
                                        let _ = app.emit("chat-stream-event", ChatStreamChunkEvent {
                                            stream_id: stream_id.clone(),
                                            kind: "data".into(),
                                            data: trimmed.to_string(),
                                        });
                                    }
                                }
                            }
                        }
                        Some(Err(e)) => {
                            let _ = app.emit("chat-stream-event", ChatStreamChunkEvent {
                                stream_id: stream_id.clone(),
                                kind: "error".into(),
                                data: format!("流式传输中断: {e}"),
                            });
                            break;
                        }
                        None => {
                            let _ = app.emit("chat-stream-event", ChatStreamChunkEvent {
                                stream_id: stream_id.clone(),
                                kind: "done".into(),
                                data: "eof".into(),
                            });
                            break;
                        }
                    }
                }
            }
        }

        let _ = map_clone.lock().map(|mut g| g.remove(&stream_id));
    });

    Ok(())
}

#[tauri::command]
pub fn chat_stream_abort(streams: State<'_, ActiveStreams>, stream_id: String) -> bool {
    if let Ok(mut guard) = streams.0.lock() {
        if let Some(tx) = guard.remove(&stream_id) {
            let _ = tx.send(());
            return true;
        }
    }
    false
}
