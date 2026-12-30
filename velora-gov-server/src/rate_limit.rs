use axum::{
    extract::{Request, State},
    http::StatusCode,
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[derive(Clone)]
pub struct RateLimiter {
    max_requests: usize,
    window: Duration,
    buckets: Arc<Mutex<HashMap<String, Vec<Instant>>>>,
}

impl RateLimiter {
    pub fn new(max_requests: usize, window_secs: u64) -> Self {
        Self {
            max_requests,
            window: Duration::from_secs(window_secs),
            buckets: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn check_and_record(&self, key: &str) -> bool {
        let now = Instant::now();
        let mut guard = match self.buckets.lock() {
            Ok(g) => g,
            Err(_) => return true,
        };

        let entries = guard.entry(key.to_string()).or_default();
        entries.retain(|ts| now.duration_since(*ts) < self.window);

        if entries.len() >= self.max_requests {
            return false;
        }
        entries.push(now);
        true
    }
}

pub async fn rate_limit_middleware(
    State(limiter): State<RateLimiter>,
    req: Request,
    next: Next,
) -> Response {
    let client_key = req
        .headers()
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| {
            req.headers()
                .get("x-velora-npwpd")
                .and_then(|v| v.to_str().ok())
        })
        .unwrap_or("direct-client")
        .to_string();

    if !limiter.check_and_record(&client_key) {
        return (
            StatusCode::TOO_MANY_REQUESTS,
            Json(serde_json::json!({
                "error": "RATE_LIMITED",
                "message": "Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar lagi."
            })),
        )
            .into_response();
    }

    next.run(req).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rate_limiter_blocks_after_threshold() {
        let limiter = RateLimiter::new(3, 60);
        assert!(limiter.check_and_record("192.168.1.50"));
        assert!(limiter.check_and_record("192.168.1.50"));
        assert!(limiter.check_and_record("192.168.1.50"));
        assert!(!limiter.check_and_record("192.168.1.50"));
        // Client lain tetap lolos
        assert!(limiter.check_and_record("192.168.1.51"));
    }
}
