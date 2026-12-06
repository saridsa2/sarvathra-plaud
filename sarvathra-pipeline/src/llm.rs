//! Authenticated OpenAI-compatible inference on this Mac. No remote fallback.
use crate::{Failure, Result, engine::Engines};
use serde_json::{Value, json};

pub const DEFAULT_ORIGIN: &str = "http://127.0.0.1:18081";
pub const DEFAULT_MODEL: &str = "sarvathra-local";

pub fn validate_origin(origin: &str) -> Result<()> {
    let url =
        reqwest::Url::parse(origin).map_err(|_| Failure("Invalid local model origin".into()))?;
    if !matches!(url.scheme(), "http" | "https")
        || !matches!(url.host_str(), Some("127.0.0.1" | "[::1]"))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(Failure("Model endpoint must be a loopback origin".into()));
    }
    Ok(())
}

fn completion(value: Value) -> Result<Value> {
    let choice = &value["choices"][0];
    if choice["finish_reason"] != "stop" {
        return Err(Failure(
            "Local model did not complete its structured answer".into(),
        ));
    }
    let text = choice["message"]["content"]
        .as_str()
        .ok_or_else(|| Failure("Missing local model output".into()))?;
    serde_json::from_str(text).map_err(|_| Failure("Invalid structured model output".into()))
}

impl Engines {
    pub(crate) async fn structured(
        &self,
        name: &str,
        schema: &Value,
        prompt: &str,
        input: &str,
    ) -> Result<Value> {
        let token = self
            .llm_token
            .as_deref()
            .filter(|s| s.len() >= 32)
            .ok_or_else(|| Failure("Configure the private local model credential".into()))?;
        let response = self.llm_client.post(format!("{}/v1/chat/completions", self.llm_origin.trim_end_matches('/')))
            .bearer_auth(token).json(&json!({
                "model":self.llm_model, "stream":false, "temperature":0, "max_tokens":1800,
                "response_format":{"type":"json_schema","json_schema":{"name":name,"strict":true,"schema":schema}},
                "messages":[{"role":"system","content":prompt},{"role":"user","content":input}]
            })).send().await.map_err(|_| Failure("Local language model is unavailable".into()))?;
        if !response.status().is_success() {
            return Err(Failure(format!(
                "Local model returned HTTP {}",
                response.status().as_u16()
            )));
        }
        // Bound parsing memory and never leak response bodies, prompts or credentials in errors.
        let mut response = response;
        let mut body = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| Failure("Model response interrupted".into()))?
        {
            if body.len() + chunk.len() > 1024 * 1024 {
                return Err(Failure("Model response exceeds limit".into()));
            }
            body.extend_from_slice(&chunk);
        }
        completion(
            serde_json::from_slice(&body).map_err(|_| Failure("Invalid model response".into()))?,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_remote_destinations_and_ambiguous_origins() {
        for url in [
            "http://192.168.1.2:8000",
            "https://example.com",
            "http://localhost:8000",
            "http://user@127.0.0.1",
            "http://127.0.0.1/path",
            "http://127.0.0.1?target=x",
        ] {
            assert!(validate_origin(url).is_err());
        }
        assert!(validate_origin(DEFAULT_ORIGIN).is_ok());
        assert!(validate_origin("http://[::1]:18081").is_ok());
    }
    #[test]
    fn refuses_truncated_or_unstructured_answers() {
        let valid = json!({"choices":[{"finish_reason":"stop","message":{"content":"{\"answer\":\"Friday\"}"}}]});
        assert_eq!(completion(valid.clone()).unwrap()["answer"], "Friday");
        let mut truncated = valid.clone();
        truncated["choices"][0]["finish_reason"] = json!("length");
        assert!(completion(truncated).is_err());
        let mut prose = valid;
        prose["choices"][0]["message"]["content"] = json!("Here is your answer");
        assert!(completion(prose).is_err());
    }
}
