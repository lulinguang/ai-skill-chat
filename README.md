# AI Skill Chat

AI Skill Chat 是一个基于 React、TypeScript 和 Express 的 AI 角色聊天应用，支持多角色单聊、多人群聊、长期记忆、关系状态、角色日记、TTS、内容审核、自定义角色和角色分享广场。

## 技术栈

- 前端：React 18、TypeScript、Vite、TailwindCSS、Zustand
- 后端：Express、TypeScript、sql.js（SQLite/WASM）
- AI：OpenAI 兼容 Chat Completions API
- 认证：邮箱验证码 + JWT
- 语音：腾讯云 TTS（可选）

## 本地运行

1. 安装 Node.js 20 或更高版本。
2. 安装依赖：

   ```bash
   npm install
   ```

3. 复制 `.env.example` 为 `.env`，填写服务端配置。
4. 启动后端：

   ```bash
   npm run server
   ```

5. 另开终端启动前端：

   ```bash
   npm run dev
   ```

前端默认运行在 `http://localhost:5173`，开发服务器会把 `/api` 请求代理到 `http://localhost:3000`。

## 检查与构建

```bash
npm run check
npm run build
```

生产构建输出到 `dist-release/`。生产环境可以让 Express 托管该目录。

## 配置说明

- `.env.example` 只包含配置模板，不要把真实 `.env` 提交到 GitHub。
- AI API Key、管理员密码、JWT 密钥、内容审核 Key、腾讯云凭证等只应保存在本地或部署环境。
- 用户对话、账号、论坛数据和 SQLite 数据库属于运行时数据，不应提交到仓库。
- 角色提示词位于 `api/services/`，其中部分角色配置为 Markdown 文件。

## 开源边界

本仓库不包含以下内容：

- API Key、管理员密码、JWT 密钥、SMTP 凭证、腾讯云凭证；
- `data/` 用户数据库、对话、长期记忆、验证码和备份；
- `logs/`、`node_modules/`、`dist/`、`dist-release/`；
- 本地 IDE/代理工具状态和个人部署配置；
- 未确认具有开源授权的角色头像、场景图片及赞助二维码素材。

角色设定、角色名称、图片和相关作品归其相应权利人所有。本项目中的相关内容仅用于学习、研究或非商业社区交流，请根据实际授权情况决定公开发布范围。

## 安全提醒

论坛中的角色 System Prompt 属于用户生成内容，服务端应将其视为不可信输入。部署公开实例时，请设置独立的 AI API Key、管理员密码和邮件配置，并定期备份数据库。

## 许可证与第三方内容

本项目原创源代码采用 MIT License 发布。

项目中涉及的角色名称、角色设定、世界观、同人内容及相关作品归其各自权利人所有，不因本项目采用 MIT License 而获得授权。未获得明确授权的第三方素材不包含在本项目的开源许可范围内。

本仓库不包含未确认授权的角色图片、场景素材、赞助二维码和运行时数据。
