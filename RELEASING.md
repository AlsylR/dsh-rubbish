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

`dsh-rubbish` 这个包名在 2026-12-31 查 npm registry 时是空闲的（404），发布前再确认一次。若被占用，改成带 scope 的包名（如 `@AlsylR/dsh-rubbish`），同时把 `package.json` 的 `name` 和 `cordis.patch.yml` 里的 `name:` 一起改掉。

先登录 npm：

```powershell
npm login
# 若本机没有 npm：先安装 Node.js（自带 npm），或使用你已配置好的 npm/pnpm 发布。
```

确认打包内容（可选）：

```powershell
npm pack --dry-run
```

发布（在 main 上、工作区干净时）：

```powershell
npm publish --access public
```

## 4. 打标签、发 GitHub Release

```powershell
git tag v0.1.0
git push origin v0.1.0
```

在 GitHub 仓库的 Releases 里用这个 tag 建一个 Release，附上简短说明（首次发布：会话菜单删除→Rubbish，15 天自动清除，支持还原/彻底删除）。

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

- [ ] `package.json` 里 `private` 已删除，`name` 是最终包名
- [ ] `repository`/`homepage`/`bugs` 已填真实地址
- [ ] `lib/client.js` 已按 `src/client.js` 重新构建并入库
- [ ] 仓库内没有本机路径、密钥、个人会话数据
- [ ] README 的安装命令里的 `AlsylR` 已替换
- [ ] `npm publish --access public` 成功
- [ ] 干净 profile 安装验证通过
