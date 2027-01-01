# Rubbish

**DeepSeek Harness（DSH）** 的对话回收站插件。点「删除」后对话不会立刻消失，而是先放进 **Rubbish**，保留 **15 天** 后自动彻底清除；期间可以还原，也可以在 Rubbish 页面里立刻彻底删除。

> 在 Windows + DSH `0.4.0-rc.2` 上实测；其他平台预期可用但未实测。界面文字目前为中文。

[English](README.md)

## 功能

- 每个会话的右键菜单里都有带垃圾桶图标的「删除」。
- 侧栏新增 **Rubbish** 页面和数量角标。
- 列表显示对话标题、删除时间、剩余天数和到期时间。
- 「还原」把对话放回列表；「还原」和「彻底删除」都会先弹出确认框，还原按钮绿色、彻底删除按钮红色，便于区分。
- **批量操作**：点「批量选择」后每行出现复选框，支持「全选」/「取消全选」、「还原所选」和「彻底删除所选」，两个操作都会先弹确认框（显示数量和标题）。单个失败不影响其余条目，结束后汇总成功、占用待清和失败的数量。
- **15 天自动清除**：宿主启动 2 秒后先补扫一次，之后每小时检查；DSH 没开的期间不执行，下次启动补清。
- **完全本地**：无网络请求、无遥测、无运行时依赖。

## 原理

移入 Rubbish 是软删除：

1. 停止该对话正在运行的工作；
2. 用 DSH 归档把它从正常会话列表隐藏；
3. 在账本里记一条记录。

对话日志在 Rubbish 期间仍留在 DSH 的会话存储里。彻底删除时调用 DSH 自己的 `workspaceRegistry.deleteSession()`，因此沿用 DSH 的清理规则（根会话连同子代理和侧边对话一起删；普通分叉是独立副本，不跟着删）。

- 账本：`$DSH_HOME/storages/rubbish/trash.json`，默认 `~/.dsh/storages/rubbish/trash.json`。
- 彻底删除时同时清理 `$DSH_HOME/storages/session_projcache/sessions/` 下该会话的投影缓存。
- 15 天从点「删除」时开始算；还原后再次删除会重新计时。

### 已知限制

- **仍被本进程占用的会话**无法当场物理删除，会标记为等待清除，下次启动 DSH 时删除。
- **仅支持 JSONL 会话存储**；DSH 的 SQLite 会话后端不支持删除单个会话，插件会返回不支持，不会去改数据库。
- **与 DSH 自带「已归档」共用隐藏状态**：被删除的会话也会出现在「已归档」视图里；从那里取消归档会被当作还原，并自动移出 Rubbish。
- **自动清除只在插件启用时运行**；禁用或卸载后，已有 Rubbish 记录仍是归档状态，不会自动清理。
- **不是取证级擦除**：附件库、分叉会话、导出文件、日志、备份和其他插件的数据（如费用账本）不会被清理。彻底删除后无法恢复。
- **界面语言**：目前只有中文文案。

## 安装

要求：DSH 桌面版或 Web 版（实测 `0.4.0-rc.2`），使用默认的 JSONL 会话持久化。

### 从 npm 安装（推荐）

从 npm 安装：

- 打开 DSH 的 **插件（Plugins）** 页面，用安装外部 bundle 的入口输入 `dsh-rubbish`；或
- 在终端安装、把包名加入 profile bundles，然后重启 DSH 或重开窗口：

```powershell
dsh plugin --profile desktop add dsh-rubbish
# 再把 "dsh-rubbish" 加进 ~/.dsh/profiles/desktop/package.json 的 dsh.profile.bundles
```

### 从 GitHub 安装

用 Plugins 页面的安装入口填 Git 地址（如 `github:AlsylR/dsh-rubbish`），或克隆后本地安装：

```powershell
git clone https://github.com/AlsylR/dsh-rubbish.git
dsh plugin --profile desktop add ./dsh-rubbish
# 再把 "dsh-rubbish" 加进 ~/.dsh/profiles/desktop/package.json 的 dsh.profile.bundles
```

安装后重启 DSH 或重开窗口以加载客户端 bundle。已构建的 `lib/client.js` 随仓库提供，安装用户不需要自行构建。

## 使用

1. 在侧栏右键会话，点「删除」。
2. 会话从正常列表消失，进入侧栏的 **Rubbish**。
3. 打开 Rubbish，可以「还原」或「彻底删除」，两者都会先让你确认。要一次处理多个，点「批量选择」勾选条目（或用「全选」），再点「还原所选」或「彻底删除所选」。

当前正在聊的会话也可以删除，主视图会自动清空。

## 开发

纯 JavaScript，无依赖：

- `lib/index.js`：宿主侧（HTTP 路由、账本、归档/还原/清除、定时清扫与对账）。
- `src/client.js`：客户端源码（无 JSX）；`scripts/build-client.mjs` 把它包装成 `lib/client.js`。
- `cordis.patch.yml`：向 DSH profile 插入宿主行。

```powershell
node scripts/build-client.mjs
node --check lib/index.js
node --check lib/client.js
```

改了 `src/client.js` 后要重新构建并提交 `lib/client.js`。改了已安装插件目录里的文件后，要重启 DSH 或重开窗口才会加载新的客户端 bundle。

宿主 HTTP 接口（仅 owner；POST 体上限 4 KB）：

- `GET /dsh-rubbish/state`
- `POST /dsh-rubbish/trash`：`{ "sessionId": "...", "title": "..." }`
- `POST /dsh-rubbish/restore`：`{ "sessionId": "..." }`
- `POST /dsh-rubbish/purge`：`{ "sessionId": "..." }` → `{ "mode": "immediate" | "pending" | "gone" }`

## 致谢与许可

MIT，见 [LICENSE](LICENSE)。

宿主路由的 owner 守卫与有界 JSON 读取思路参考了 [`dsh-claude-style`](https://github.com/Nwflower/dsh-claude-style) 的 `session-delete` 路由（MIT，Nwflower），本插件为重写实现。
