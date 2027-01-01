# 发布清单（维护者）

发布走 GitHub Actions 的 **npm Trusted Publishing**（OIDC）：推版本 tag 自动发 npm，不需要也不保存任何 npm token / GitHub secret。仓库：<https://github.com/AlsylR/dsh-rubbish>。

## 发布前

1. 改代码并测试；改了 `src/client.js` 就运行 `node scripts/build-client.mjs`，把重新生成的 `lib/client.js` 一起提交（CI 和发布 workflow 都会检查两者一致）。
2. 提升 `package.json` 的 `version`（如 `0.1.2`）；`private` 不能有，`repository` / `homepage` / `bugs` 指向 `AlsylR/dsh-rubbish`。
3. 确认提交里没有本机路径、密钥、个人会话数据或临时文件。

## 发布

1. 提交并推 `main`：

```powershell
git add -A
git commit -m "feat: ..."
git push origin main
```

2. 推版本 tag（`v` + `package.json` 的 `version`，如 `0.1.2` → `v0.1.2`）：

```powershell
git tag v0.1.2
git push origin v0.1.2
```

推送 tag 会触发 `.github/workflows/publish.yml`（Actions 里的 **Publish to npm**）：

- 校验 tag 与 `package.json` 版本一致；
- 重建并校验 `lib/client.js` 无差异，`node --check` 宿主与客户端；
- `npm publish`：npm CLI 用 GitHub OIDC（`id-token: write`）换一次性发布凭据，自动生成 provenance；workflow 里没有 `NODE_AUTH_TOKEN`，仓库也没有 npm secret。

3. 在仓库 Actions 确认 **Publish to npm** 成功。不要为已成功的版本重复推 tag / 重跑发布：registry 已有该版本会失败，也不要用同一 tag 重新发新版（版本号必须提升）。
4. 等 registry 生效并核对：

```powershell
$j = (Invoke-WebRequest ('https://registry.npmjs.org/dsh-rubbish?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())).Content | ConvertFrom-Json
$j.'dist-tags'.latest
$j.versions.PSObject.Properties.Name
```

`latest` 切到新版本才算上线。分阶段发布校验期间 npm 网页的 Versions 页显示 Validating，`latest` 仍是旧版本；`0.0.0-stage` 是 npm 自动生成的占位版，不是真实版本。校验一般几十秒到几分钟；如进入人工审核，在 npm 的 Staged Packages 页按 2FA 批准。期间不要重复发布（409 `Cannot publish over previously staged version` 只说明已经暂存过）。

5. 在 GitHub Releases 里用同一个 tag 建 Release，附简短说明。
6. 干净目录验证安装：`pnpm add dsh-rubbish@<version>`；或 DSH 插件页安装 `dsh-rubbish`，走一次删除→还原→彻底删除。

## Trusted Publisher 配置（首次发布前必须保存；换仓库或 fork 需重做）

npmjs.com → 包 `dsh-rubbish` → **Settings → Trusted Publisher → GitHub Actions**：

- Organization or user：`AlsylR`
- Repository：`dsh-rubbish`
- Workflow filename：`publish.yml`（只填文件名，必须与 `.github/workflows/publish.yml` 完全一致）
- Environment name：留空
- Allowed actions：只勾 **Allow npm publish**（`npm stage publish` 始终允许；`npm dist-tag` 不需要）

保存后提供方和必填字段不能改，要换只能删了重建。npm 保存时不校验，写错会在首次发布时失败。前提：GitHub-hosted runner、`id-token: write`、Node ≥ 22.14 且 npm ≥ 11.5.1（workflow 用 Node 24，不需要 `--provenance`）。

只有 npm 上已保存这条连接，推 tag 触发的 workflow 才能发布成功；没保存时会在 `npm publish` 步骤因 OIDC 未授权失败。

## 紧急备用：手动发布（只在 Trusted Publishing 不可用时）

账号开了 2FA，`pnpm login` 的普通凭据直接 `publish` 会 403。在 npm 网页 Access Tokens 生成临时的 Granular Access Token（Read and write、All packages、勾选 Bypass 2FA、短期有效），本机配置后发布：

```powershell
& <node> <pnpm.mjs> config set //registry.npmjs.org/:_authToken "<token>"
& <node> <pnpm.mjs> publish --access public --no-git-checks
```

发完立刻在网页吊销该 token，并执行 `pnpm config delete //registry.npmjs.org/:_authToken`。token 不进仓库、不进聊天。正常发版不要走这条路。

## 让插件更容易被发现

- GitHub 仓库 Topics 建议：`deepseek-harness`、`dsh-plugin`、`dsh`、`recycle-bin`。
- 想进 DSH 插件索引/市场（如果有），按对应索引格式提交；本仓库只保证 GitHub + npm 两种安装方式。

## 发布前检查

- [ ] `package.json` 的 `version` 已提升，且与要推的 tag（`v<version>`）一致
- [ ] `lib/client.js` 已按 `src/client.js` 重新构建并入库
- [ ] 仓库内没有本机路径、密钥、npm token、个人会话数据
- [ ] 推送 tag 后 Actions 的 **Publish to npm** 成功
- [ ] npm registry 的 `dist-tags.latest` 已是目标版本（不是 `0.0.0-stage`）
- [ ] 仓库和本机没有残留的 npm 发布 token / secret
- [ ] 干净目录安装验证通过
