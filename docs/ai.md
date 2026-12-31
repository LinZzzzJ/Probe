# 用自己的 AI 服务分析一次测量

先向服务方确认协议、地址和可用模型名。配置这些信息不会发起请求。点击「测试连接」会向指定模型发一条只要求回复 OK 的请求，可能产生少量费用。模型返回非空文本后，界面显示连接成功。提问会另外发出一次请求。

## 地址和认证

| 协议 | 基址示例 | 实际请求路径 | 密钥 |
| --- | --- | --- | --- |
| OpenAI 兼容 | `https://api.openai.com/v1` | `/v1/chat/completions` | Bearer |
| 本机 OpenAI 兼容服务 | `http://127.0.0.1:11434/v1` | `/v1/chat/completions` | 服务无需认证时留空 |
| Anthropic | `https://api.anthropic.com` | `/v1/messages` | x-api-key |

地址如果只包含主机和端口，会自动补上 `/v1`。已有路径按原样保留，仅补齐协议的接口后缀。也可以粘贴完整接口地址。请勿在地址中放密钥、用户名、密码或查询参数。模型名称应与服务端提供的 ID 一致。

请求由运行 Probe 后端的电脑直接发出。HTTP 仅允许 `127.0.0.1`、`localhost` 和 `[::1]`。其中 `localhost` 按 IPv4 回环地址处理。如果 Probe 在 WSL 里运行，本机地址指向该环境，请确认它能访问模型服务。远程服务需要 HTTPS 和有效证书。这里不跟随重定向，不读取代理环境变量，也不会自动重试。

## 数据边界

- API Key 随本次请求交给本地后端，再以请求头发送给选定的服务。适配器不存储、不记录密钥。只使用可信任的地址，切换服务时重新核对地址和凭据。
- 测试不携带工程信息。提问仅发送本次问题和当前测量摘要，不自动附加整个工程、文件、设备地址或聊天记录。用户在问题或摘要中写入的内容仍会被所选服务接收，敏感内容请先移除。
- 回答只用于辅助判断。适配器不向模型提供工具调用、设备控制或修改测试判据的权限。请查阅设计规范并复核模型提出的建议。
- 支持单次非流式文本回复。暂不支持需要浏览器登录、专用签名、仅支持 Responses API、要求跟随重定向或依赖查询字符串认证的服务。

## 适配器和测试

`server.ai.ask(payload)` 接受字典。配置字段为 `provider`（`openai` 或 `anthropic`）、`baseUrl`、`model` 和可选的 `apiKey`。操作字段 `action` 为 `test` 或 `ask`。提问还需 `question`（最多 2,000 字符），`context` 可省略。

摘要仅取以下扁平字段，保留数字或每项至多 320 个字符的文本。嵌套对象和其他字段会被忽略。

```text
step  module  point  reference  net  instrument  mode
expected  value  unit  status  source  notes
```

成功返回 `{"answer": "..."}`。失败抛出中文 `ValueError`，不把服务方错误正文带回界面。套接字超时为 40 秒，单次响应上限为 512 KiB。

从 Probe 项目根目录执行离线测试，测试只使用临时回环端口和虚构凭据。

```bash
python3 -B -m unittest discover -s tests -p test_ai.py -v
```
