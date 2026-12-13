# AI Skill Chat

一个自托管的 AI 角色对话应用。支持多角色单聊、AI 群聊、长期记忆、情绪与好感度、角色日记、语音合成、内容审核、自定义角色，以及角色分享广场与讨论区。

前端 React + TypeScript + Vite，后端 Express + TypeScript，数据用 sql.js（SQLite/WASM）持久化，部署时只需要一个 Node 进程。

> 本项目为同人性质的技术demo，非商业用途。角色名称、设定与世界观归其各自权利人所有，详见[许可证与第三方内容](#许可证与第三方内容)。

## 功能

**对话**

- 多角色单聊，内置角色提示词位于 `api/services/*-prompt.md`
- AI 群聊：2–4 个角色同场，按顺序接话，群内事件也会进入记忆
- 流式输出（SSE），支持中途停止
- 图片输入、Markdown 渲染、表情与语音条

**记忆与关系**

- 长期记忆自动提取与检索
- 滚动对话摘要，控制上下文长度
- 情绪状态与好感度，随对话缓慢变化
- 角色日记、主动搭话（可在设置中逐项关闭）

**账号**

- 邀请码注册 + 邮箱验证码登录
- 可选设置登录密码；忘记密码可回到验证码登录
- 修改密码需邮箱验证码，修改后其他设备登录态失效
- 账号注销（级联删除对话、角色与端点配置）

**内容与社区**

- 角色广场：角色卡分享码导入 / 导出，提示词授权协议（EPK216open / EPK216use）
- 讨论区：纯文字讨论，与角色卡分离
- 自定义角色：写人设、定性格，本地保存并可同步云端

**运营**

- 管理控制台：邀请码发放、账号封禁、内容审核、反馈处理、端点审核
- 站方 AI 端点与生成参数（思考强度 / 温度 / 输出上限）可在后台调整
- 用户可自愿提交自有 API 端点，需管理员审核地址

**语音**

- 腾讯云 TTS 语音复刻（可选，需自行开通）
- 支持指定角色自动播报

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 18、TypeScript、Vite、TailwindCSS、Zustand |
| 后端 | Express、TypeScript、sql.js（SQLite/WASM） |
| AI | 任意 OpenAI 兼容的 Chat Completions 接口 |
| 认证 | 邮箱验证码 + 可选密码 + JWT |
| 邮件 | Nodemailer（SMTP） |
| 语音 | 腾讯云 TTS（可选） |
| 安全 | helmet、express-rate-limit、多层内容审核 |

## 目录结构

```
api/                    后端
  index.ts              入口、中间件与静态托管
  routes/               路由（auth / chat / groups / forum / admin ...）
  services/             业务逻辑（AI、记忆、审核、论坛、端点 ...）
  services/*-prompt.md  内置角色提示词
src/                    前端
  pages/                页面（登录、聊天、设置、论坛、角色广场、管理台）
  components/           UI 组件
  store/                Zustand 状态
  utils/                工具（同意记录、管理员鉴权、角色头像映射）
shared/types.ts         前后端共用类型
public/                 静态资源与站点页面（promo / tos / privacy / 协议全文）
scripts/                构建辅助脚本
data/                   运行时数据（自动生成，不入库）
```

## 快速开始

### 环境要求

- Node.js 20 或更高版本
- 一个可用的 SMTP 邮箱（用于发送登录验证码）

### 安装依赖

```bash
npm install
```

### 配置环境变量

复制模板并填写：

```bash
cp .env.example .env
```

至少需要填写 `ADMIN_EMAIL` 与 SMTP 相关项，否则登录流程不可用。完整说明见[环境变量](#环境变量)。

### 启动

开发模式（前后端分别启动）：

```bash
npm run server     # 后端，默认 http://localhost:3000
npm run dev        # 前端，默认 http://localhost:5173
```

也可以一条命令同时启动：

```bash
npm start
```

开发服务器会把 `/api` 请求代理到 `localhost:3000`。

首次启动会自动生成 `data/app.sqlite` 与 `data/.jwt-secret`。访问 `/admin` 进入管理控制台，先发放一个邀请码，再访问 `/login` 注册。

## 环境变量

| 变量 | 必填 | 说明 |
|---|---|---|
| `PORT` | 否 | 后端端口，默认 `3000` |
| `ADMIN_EMAIL` | **是** | 管理员登录邮箱。**没有默认值，缺失时服务拒绝启动** |
| `AI_API_KEY` | 否 | 站方 AI Key；也可在管理控制台配置 |
| `AI_API_BASE_URL` | 否 | 默认 `https://api.openai.com/v1` |
| `AI_MODEL` | 否 | 默认 `gpt-4o` |
| `SMTP_HOST` | **是** | 如 `smtp.qq.com` |
| `SMTP_PORT` | **是** | 通常 `465`（SSL） |
| `SMTP_USER` | **是** | 发件邮箱账号 |
| `SMTP_PASS` | **是** | SMTP 授权码，**不是邮箱登录密码** |
| `SMTP_FROM` | 否 | 对外显示的发件地址；真实地址会作为 `Reply-To` |
| `SMTP_FROM_NAME` | 否 | 发件人显示名，默认 `AI Skill Chat` |
| `MAIL_APP_NAME` | 否 | 邮件模板中的应用名 |
| `JWT_SECRET` | 否 | 不填则自动生成并持久化到 `data/.jwt-secret`；多实例部署建议显式设置 |

管理员密码单独保存在 `.admin-password.json`，首次在管理控制台设置。

## 检查与构建

```bash
npm run check      # 前端 + 后端 TypeScript 类型检查
npm run build      # 构建到 dist-release/
```

`build` 会依次执行：清理 `dist-release` → `tsc -b` → `vite build` → 生成 gzip 副本。

生产环境让 Express 托管 `dist-release/` 即可，无需额外的静态服务器：

```bash
NODE_ENV=production npm run server
```

建议前置一个反向代理（Nginx / Caddy）处理 TLS、压缩和限流，并把真实客户端 IP 通过 `X-Forwarded-For` 传进来，否则按 IP 的限流与封禁会全部落在代理上。

## 素材说明

**仓库不包含角色立绘与背景图**，原因见下一节。因此直接启动后，以下位置会显示为空白或裂图：

| 路径 | 用途 |
|---|---|
| `public/avatars/*.webp` | 角色头像（首页演示、角色列表、聊天窗口） |
| `public/promo-bg.webp` `.jpg` | 首页背景 |
| `public/room-scenes/*` | 记忆房间场景 |
| `public/favicon.ico` | 站点图标 |

自己使用时，把同名的图片放进对应目录即可，代码按固定文件名引用，不需要改配置。头像文件名需与 `src/utils/skillAvatars.ts` 中的映射一致。

首页（`public/promo.html`）里的头像与背景同样依赖上述文件。

## 开源边界

本仓库**不包含**以下内容：

- API Key、管理员密码、JWT 密钥、SMTP 凭证、腾讯云凭证；
- `data/` 下的数据库、对话、记忆、验证码与备份；
- `logs/`、`node_modules/`、`dist/`、`dist-release/`；
- 未确认具有开源授权的角色头像、场景图片与赞助二维码；
- 个人部署配置与本地 IDE/代理工具状态。

`public/tos.html` 与 `public/privacy.html` 是**基础示例条款**，部署前请根据你的实际情况（服务器所在地、数据保留策略、联系方式等）自行修改，必要时请专业人士审阅。

## 安全提醒

- 角色提示词、论坛内容、用户自填端点均属不可信输入，服务端已做隔离与审核，二次开发时不要在提示词拼接中加入特权指令。
- 所有 `/api/chat` 与 `/api/chat/stream` 请求都在服务端校验登录态，前端的隐藏不构成权限控制。
- 公开部署时请使用独立的 API Key 与管理员密码，定期备份 `data/app.sqlite`。
- 若把 Node 直接暴露在公网，注意 `trust proxy` 与 `X-Forwarded-For` 的信任边界，避免客户端伪造来源 IP 绕过限流。

## 许可证与第三方内容

本项目原创源代码采用 [MIT License](LICENSE) 发布。

项目中涉及的角色名称、角色设定、世界观、同人内容及相关作品归其各自权利人所有，**不因本项目采用 MIT License 而获得授权**。未获得明确授权的第三方素材不包含在本项目的开源许可范围内。

本仓库不包含未确认授权的角色图片、场景素材、赞助二维码和运行时数据。
