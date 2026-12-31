# 发布清单（维护者）

把 Rubbish 发到 GitHub 并让其他 DSH 用户一条命令/在插件页就能装，按这个顺序做。需要本机登录 GitHub（HTTPS + PAT，或 SSH）；npm 发布需要 npm 账号。

## 1. GitHub 仓库

公开仓库已建：<https://github.com/AlsylR/dsh-rubbish>（2026-12-31）。首次推送在本目录执行：

```powershell
git init -b main
git config user.name "AlsylR"
git config user.email "363081031+AlsylR@users.noreply.github.com"
git add .
git commit -m "feat: Rubbish recycle bin plugin for DSH"
git remote add origin https://github.com/AlsylR/dsh-rubbish.git
git push -u origin main
```

推送时按 Git 提示登录（或提前配好 PAT/SSH）。不要把 token 写进任何文件。

## 2. 仓库元数据

`package.json` 已含 `repository` / `homepage` / `bugs` 指向 `AlsylR/dsh-rubbish`。如果换仓库或 fork 成自己的名字，同步改这三处和 README 里的 Git 地址。

## 3. 发布到 npm（让别人只输 `dsh-rubbish` 就能装）

`dsh-rubbish` 已在 2026-12-31 首发 `0.1.0`（npm latest）；后续版本继续用同一包名并提升 `package.json` 的 `version`。若换名/被占用，改成带 scope 的包名（如 `@AlsylR/dsh-rubbish`），同时改 `package.json` 的 `name` 和 `cordis.patch.yml` 里的 `name:`。

这个账号开了 2FA：普通 `npm login`/`pnpm login` 的登录凭据直接 `publish` 会 403（`Two-factor authentication or granular access token with bypass 2fa enabled is required...`）。做法：

1. npmjs.com 登录后打开 `https://www.npmjs.com/settings/always05201/tokens` → **Generate New Token → Granular Access Token**。
2. 名称自取；权限 **Read and write**，Packages and scopes 选 **All packages**；勾选 **Bypass two-factor authentication (2FA)**；生成并复制 token（只给这一次发布用）。
3. 在本机仓库目录配置并发布（把 `<node>`、`<pnpm.mjs>` 换成内置 node 与 pnpm 路径；token 不要写进仓库或聊天）：

```powershell
& <node> <pnpm.mjs> config set //registry.npmjs.org/:_authToken "<token>"
& <node> <pnpm.mjs> publish --access public --no-git-checks
```

4. 发完吊销：npm 网页 Access Tokens 里删掉该 token；本机执行 `pnpm config delete //registry.npmjs.org/:_authToken`。

**分阶段发布（staged publishing）的坑：** npm 现在会把新版本先放进暂存区；`publish` 显示 Published 不等于已上线。registry 会先生成 `0.0.0-stage` 占位版本（`latest` 暂时指向它），真实版本如 `0.1.0` 在 Versions 页显示 Validating，等自动校验完成后 `latest` 才切到真实版本（本次约等几十秒）。校验期间 Staged Packages 页和 `pnpm stage list` 可能显示为空；不要重复 publish（409 `Cannot publish over previously staged version` 只说明已经暂存过）。如进入人工审核，要在 Staged Packages 里用 2FA 批准。最终以 `https://registry.npmjs.org/dsh-rubbish` 的 `dist-tags.latest` 和 `versions` 为准：`latest` 是目标版本才算上线。

## 4. 打标签、发 GitHub Release

发布成功后用新版本号打 tag：

```powershell
git tag v<version>   # 如 v0.1.1
git push origin v<version>
```

在 GitHub 仓库的 Releases 里用该 tag 建 Release，附上简短说明。`v0.1.0` 的 tag 已推送；首个 GitHub Release 尚未创建。

## 5. 装到 DSH 验证一次“用户路径”

在一个干净的 DSH profile（或先卸载本机旧版本）里按 README 的安装方式安装一次，确认：

- Plugins 页能看到并启用 `dsh-rubbish`；
- 重启/重开窗口后会话菜单出现带垃圾桶图标的「删除」；
- 删除→Rubbish 页面→还原→再次删除→彻底删除→重启补清都正常。

## 6. 让插件可被发现的后续动作

- GitHub 仓库 Topics 建议：`deepseek-harness`、`dsh-plugin`、`dsh`、`recycle-bin`。
- 想进 DSH 的插件索引/市场（如果有）再按对应索引格式提交；本仓库当前只保证 GitHub + npm 两种安装方式。
- 每次改 `src/client.js` 都要 `node scripts/build-client.mjs`，把重新生成的 `lib/client.js` 一起提交；CI 会检查两者一致。

## 发布前检查

- [ ] `package.json` 的 `version` 已提升，`private` 已删除，`name` 是最终包名
- [ ] `repository`/`homepage`/`bugs` 指向真实地址
- [ ] `lib/client.js` 已按 `src/client.js` 重新构建并入库
- [ ] 仓库内没有本机路径、密钥、个人会话数据
- [ ] npm registry 的 `dist-tags.latest` 已是目标版本（不是 `0.0.0-stage`）
- [ ] 临时发布 token 已吊销，本机 authToken 配置已删除
- [ ] 干净 profile 安装验证通过
