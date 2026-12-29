function redact(value){return String(value).replace(/\b(?:sk-[\w-]{15,}|gh[pousr]_[\w]{15,}|github_pat_[\w_]{15,})\b/g,'[REDACTED_TOKEN]').replace(/((?:api[_-]?key|password|secret|access[_-]?token|authorization)\s*[=:]\s*["']?)[^\s"',;]+/gi,'$1[REDACTED]').replace(/https:\/\/[^/@\s]+:[^/@\s]+@/g,'https://[REDACTED]@');}
module.exports={redact};
