# 部署到 Ubuntu 服务器

这份说明记录一次实际部署：阿里云 ECS，Ubuntu 24.04，深圳地域。目标是从登录服务器开始，把本项目跑起来，并让它在后台一直运行。

本地开发仍按 `docs/SITE.md`：在项目目录执行 `node server.js`，浏览器打开 `http://127.0.0.1:4173`。

## 这台机器上的结果

- 网站可以通过 `http://公网IP:4173` 打开。
- 五大联赛名单能取到，第一次会比较慢。
- `pictures/players/` 里自己放的照片能显示。
- 没有本地照片的球员会显示队徽。大陆服务器访问不了英文维基，所以维基头像出不来。拉名单时还会去问维基，问不到会等到超时，这是第一次加载慢的主要原因。

## 1. 登录 Ubuntu

1. 打开阿里云 ECS 控制台，地域选实例所在地域，这次是 **华南 1（深圳）**。
2. 进入实例，用 **Workbench** 远程连接。
3. 登录名默认是 `root`，密码是重置实例密码时设的那个。

登录成功后，提示符会停在服务器的 shell 里。后面的命令都在这里执行。

这台 99 元套餐是 2 核 2G、3M 固定带宽、40G 系统盘。练习部署够用。不要改规格、带宽和系统盘大小，否则可能失去同价续费资格。

## 2. 安装 Node 和 Git

```bash
sudo apt update
sudo apt install -y nodejs git
node -v
git --version
```

能看到版本号就可以。这个项目没有第三方依赖，不需要执行 `npm install`。

## 3. 把代码放到服务器

```bash
cd ~
git clone https://github.com/RonLiYilai/football-squad-app.git
cd football-squad-app
pwd
```

`pwd` 应显示 `/root/football-squad-app`。如果 clone 失败，用 Workbench 把本地项目目录上传到这个路径。

确认服务能对外监听：

```bash
grep -n "HOST\|server.listen" server.js
```

当前代码应包含：

```js
const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || "127.0.0.1";
```

以及：

```js
server.listen(port, host, () => {
  console.log(`Squad board at http://${host}:${port}`);
});
```

如果服务器上还是旧代码，`server.listen` 写死了 `127.0.0.1`，外网打不开。可临时改成：

```bash
sed -i 's/server.listen(port, "127.0.0.1"/server.listen(port, "0.0.0.0"/' server.js
```

长期做法是让仓库里的 `server.js` 支持 `HOST`，部署时设置 `HOST=0.0.0.0`。

## 4. 先手动启动，确认能跑

```bash
cd ~/football-squad-app
HOST=0.0.0.0 PORT=4173 node server.js
```

看到类似下面这行，说明进程已经起来：

```text
Squad board at http://0.0.0.0:4173
```

这个窗口先不要关。关掉后，手动启动的进程也会停。

本机可再开一个 Workbench 窗口检查：

```bash
curl -I http://127.0.0.1:4173
```

返回 `HTTP/1.1 200 OK` 说明服务在本机已经能访问。

## 5. 放行端口，用浏览器打开

到 ECS 控制台 → 这台实例 → 安全组 → 入方向，新增一条规则：

| 项目 | 值 |
| --- | --- |
| 协议 | TCP |
| 端口 | 4173 |
| 授权对象 | `0.0.0.0/0` |

然后在自己电脑的浏览器打开：

```text
http://公网IP:4173
```

公网 IP 在实例详情页。这次部署时用的是 `4173` 端口，所以地址后面要带 `:4173`。

大陆服务器用 IP 访问这个端口，练习阶段可以不备案。如果以后要绑域名并走 80/443，需要先做 ICP 备案。

## 6. 写成系统服务，让它在后台一直运行

确认网页能打开后，回到正在跑 `node server.js` 的窗口，按 `Ctrl+C` 停掉。不停掉的话，4173 端口会被占用，系统服务起不来。

写入服务文件：

```bash
sudo tee /etc/systemd/system/squad.service >/dev/null <<'EOF'
[Unit]
Description=Football squad app
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/root/football-squad-app
Environment=HOST=0.0.0.0
Environment=PORT=4173
ExecStart=/usr/bin/node server.js
Restart=always

[Install]
WantedBy=multi-user.target
EOF
```

如果项目不在 `/root/football-squad-app`，先 `cd` 进项目目录执行 `pwd`，再改 `WorkingDirectory`。

如果 `which node` 不是 `/usr/bin/node`，把 `ExecStart` 改成 `which node` 打出来的路径。

启动并设为开机自启：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now squad
sudo systemctl status squad
```

`status` 里看到 `active (running)` 就成功了。按 `q` 退出状态页。

之后关掉 Workbench，网站也会继续运行。服务器重启后，服务会自己起来。

## 7. 以后怎么改、怎么查

常用命令：

```bash
sudo systemctl status squad  //看服务是否在跑
sudo systemctl restart squad //改完server.js重启
sudo systemctl stop squad
sudo journalctl -u squad -f //看日志
```

改完文件后：

| 改了什么 | 要不要重启服务 |
| --- | --- |
| `index.html`、`css/`、`js/` | 不用，浏览器刷新即可 |
| `pictures/players/` 里的照片 | 不用，刷新页面即可 |
| `server.js` | 要，执行 `sudo systemctl restart squad` |
| `/etc/systemd/system/squad.service` | 要，先 `sudo systemctl daemon-reload`，再 `restart` |

更新代码可以在项目目录执行：

```bash
cd ~/football-squad-app
git pull
sudo systemctl restart squad
```

`git pull` 只会拉已经推到 GitHub 的提交。只在自己电脑上改、还没 push 的内容，服务器上看不到。

## 8. 头像和速度

照片优先级是：

1. `pictures/players/` 里的本地文件，文件名对上 ESPN 球员编号，或英文全名。
2. 英文维基的缩略图。
3. 都没有时，显示球队队徽。

往服务器加照片：

```bash
cd ~/football-squad-app/pictures/players
ls
```

把图片放到这个目录后刷新页面即可，不用重启服务。扩展名用 `jpg`、`jpeg`、`png`、`webp`。重姓球员用全名或编号，不要只写姓。

大陆机器访问维基失败是网络限制，不是部署步骤做错。想让维基头像自动出现，需要把服务放到能访问维基的地域，例如香港或海外。

## 9. 出问题先看这几项

网页打不开：

```bash
sudo systemctl status squad
sudo journalctl -u squad -n 50
ss -lntp | grep 4173
```

- 服务不是 `running`：看日志里的报错。
- 本机 `curl -I http://127.0.0.1:4173` 成功，浏览器失败：检查安全组有没有放行 4173，地址有没有带端口。
- 日志里出现端口占用：还有旧的 `node server.js` 没停，先停掉再 `sudo systemctl restart squad`。

名单很慢，或提示取数失败：

```bash
curl -I -A "football-squad-app/1.0" "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams"
curl -I "https://en.wikipedia.org/w/api.php?action=query&format=json&titles=Lionel_Messi"
```

ESPN 失败时，页面拿不到名单。维基失败时，名单仍可能出来，只是没有维基头像，而且第一次会更慢。
