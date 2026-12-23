# 更新已部署的项目

这份说明记录：代码已经推到 GitHub 之后，怎样让深圳服务器上的网站用上新版本。

第一次把项目装到服务器，看 [`deploy.md`](deploy.md)。

## 更新分三步

1. 在自己电脑上提交，并推到 GitHub。
2. 登录服务器，进入项目目录，执行 `git pull`。
3. 如果改了 `server.js`，重启服务。然后刷新浏览器。

GitHub 收到推送后，服务器上的文件还是旧的。只执行 `sudo systemctl restart squad`，也只是把旧代码再启动一遍。服务器要自己去 GitHub 拉。

`git pull` 只会拉已经推到 GitHub 的提交。只在自己电脑上改、还没 push 的内容，服务器上看不到。

## 1. 确认 GitHub 上已有新代码

在自己电脑的项目目录：

```bash
git status
git log -1 --oneline
```

工作区应是干净的，最新提交应已经出现在 GitHub 的 `main` 分支上。仓库地址是：

```text
https://github.com/RonLiYilai/football-squad-app.git
```

## 2. 登录服务器并拉取

用阿里云 Workbench 登录 Ubuntu，然后：

```bash
cd ~/football-squad-app
git pull
```

成功时会看到类似 `Updating 旧提交..新提交` 的输出。然后再按下面决定要不要重启。

## 3. 如果 git pull 提示本地改动会被覆盖

这次实际遇到过：

```text
error: Your local changes to the following files would be overwritten by merge:
        server.js
Please commit your changes or stash them before you merge.
```

意思是：服务器上的 `server.js` 被改过，而且没有提交。`git pull` 要把 GitHub 上的新文件合进来，Git 先停住，避免直接盖掉服务器上的改动。

先看服务器改了什么：

```bash
cd ~/football-squad-app
git diff server.js
```

如果差异只是把监听地址从 `127.0.0.1` 改成了 `0.0.0.0`，这是部署时的临时改法。仓库里的代码已经改成读取环境变量 `HOST`。先确认系统服务里写了对外监听：

```bash
grep HOST /etc/systemd/system/squad.service
```

能看到 `Environment=HOST=0.0.0.0` 时，丢掉服务器上的这份本地修改，再拉取：

```bash
git checkout -- server.js
git pull
```

如果 `git diff` 里还有别的改动，先看清楚再决定留还是丢。

## 4. 重启服务

这次更新改了 `server.js`，拉取之后必须重启：

```bash
sudo systemctl restart squad
sudo systemctl status squad
```

`status` 里看到 `active (running)` 就成功了。按 `q` 退出。

再看启动日志：

```bash
sudo journalctl -u squad -n 20
```

应出现：

```text
Squad board at http://0.0.0.0:4173
```

然后在浏览器打开 `http://公网IP:4173` 并刷新。

改了什么、要不要重启：

| 改了什么 | 要不要重启服务 |
| --- | --- |
| `index.html`、`css/`、`js/` | 不用，浏览器刷新即可 |
| `pictures/players/` 里的照片 | 不用，刷新页面即可 |
| `server.js` | 要，执行 `sudo systemctl restart squad` |
| `/etc/systemd/system/squad.service` | 要，先 `sudo systemctl daemon-reload`，再 `restart` |

只往服务器加球员照片时，不必 `git pull`。把图片放到 `pictures/players/` 后刷新页面即可。

## 5. 更新后怎么确认

- 网页能打开。
- 五大联赛名单能取到。
- `pictures/players/` 里自己放的照片能显示。
- 没有本地照片的球员显示队徽。

网页打不开时：

```bash
sudo systemctl status squad
sudo journalctl -u squad -n 50
ss -lntp | grep 4173
```
