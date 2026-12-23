# 把域名套到这台服务器

这份说明记录一次实际操作：域名 `diomande.top`，服务器是阿里云深圳 ECS。网站本身继续由 `squad` 服务跑在 `4173` 端口。域名不写进项目代码，只做解析、反向代理和证书。

第一次部署看 [`deploy.md`](deploy.md)。之后更新代码看 [`update.md`](update.md)。

## 这台机器上的结果

- 练习阶段继续用 `http://公网IP:4173` 打开网站。
- 这台服务器在中国大陆。域名要公开访问，必须先完成 ICP 备案。
- 这次没有备案，所以不把 `diomande.top` 作为正式访问地址。
- 不备案时，可以在自己电脑的 `hosts` 里把域名指到服务器，只练习“域名怎么对应到网站”。

## 1. 确认域名能备案

到阿里云域名控制台检查：

- 域名已完成实名认证。没实名会被锁定，解析不了。
- 实名信息和备案主体一致。个人备案用自己的证件。
- 后缀在工信部可备案名单里。`.top` 可以备案。

再到备案控制台确认这台 ECS 能用来备案：包年包月、累计购买时长至少 3 个月、有公网带宽。

## 2. 提交 ICP 备案

打开 [阿里云备案系统](https://beian.aliyun.com/)：

1. 填写主体信息。
2. 填写网站信息。网站名称可用「五大联赛阵容」。备注写个人非经营性、用于阵容展示。
3. 上传证件，完成真实性核验。
4. 等阿里云初审，大约 1 到 2 个工作日。
5. 收到工信部短信后，24 小时内完成核验。
6. 等管局审核，大约 1 到 20 个工作日。

备案通过前，继续用 `http://公网IP:4173`。大陆服务器上，域名即使解析成功，没备案也会被拦住。端口改成 `4173` 也不能免除备案。

## 3. 添加解析

备案通过后，到云解析 DNS，打开「快速添加解析」：

1. 业务需求选 **将网站域名解析到服务器 IPv4 地址**。
2. 勾选：
   - `diomande.top`（对应 `@`）
   - `www.diomande.top`（对应 `www`）
3. 自定义主机记录空着。
4. IP 框只填一行服务器公网 IP。之前这台机器是 `47.115.112.48`，以 ECS 控制台现在显示的为准。
5. 点确定。

本机检查：

```bash
nslookup diomande.top
nslookup www.diomande.top
```

返回的 IP 和服务器一致，说明解析生效。

## 4. 放行 80 和 443

到 ECS 安全组入方向新增：

| 协议 | 端口 | 授权对象 |
| --- | --- | --- |
| TCP | 80 | `0.0.0.0/0` |
| TCP | 443 | `0.0.0.0/0` |

`4173` 可以继续留着，方便用 IP 访问。

## 5. 用 Nginx 转到 4173

浏览器输入域名时默认访问 80 端口。网站实际跑在 `4173`，所以要在服务器上装 Nginx，把请求转给本机 Node 服务。

```bash
sudo apt update
sudo apt install -y nginx
```

写入站点配置：

```bash
sudo tee /etc/nginx/sites-available/squad >/dev/null <<'EOF'
server {
    listen 80;
    server_name diomande.top www.diomande.top;

    location / {
        proxy_pass http://127.0.0.1:4173;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF
```

启用并检查：

```bash
sudo ln -sf /etc/nginx/sites-available/squad /etc/nginx/sites-enabled/squad
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

然后打开 `http://diomande.top`。项目代码不用改，`squad` 服务继续跑。

## 6. 开 HTTPS

HTTP 能打开后，再申请证书：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d diomande.top -d www.diomande.top
```

按提示填邮箱。成功后用 `https://diomande.top` 访问。

## 7. 备案通过后还要做的事

这两项都要做。

- 在网站底部挂 ICP 备案号，并链到 [工信部备案查询](https://beian.miit.gov.cn/)。备案地如果是广东，挂主体备案号，格式像 `粤ICP备xxxxxxxx号`。
- 网站开通后 30 天内，到 [全国互联网安全管理服务平台](https://beian.mps.gov.cn/) 办理公安备案。通过后再把公安备案号和图标放到网页底部。

## 8. 不备案时怎么练习

不备案就不能把域名公开套到这台大陆服务器上。只想看“输入域名后怎样找到服务器”，可以改自己电脑的 `hosts`。这只对这台电脑生效。

Windows 用管理员身份打开记事本，编辑：

```text
C:\Windows\System32\drivers\etc\hosts
```

在末尾加上，IP 换成服务器公网 IP：

```text
47.115.112.48 diomande.top
47.115.112.48 www.diomande.top
```

保存后执行：

```bash
ipconfig /flushdns
```

然后打开 `http://diomande.top:4173`。

放弃域名访问后，服务器可以继续用 `http://公网IP:4173`。先确认：

```bash
sudo systemctl status squad
curl -I http://127.0.0.1:4173
```

Nginx 可以留着，也可以停掉：

```bash
sudo systemctl stop nginx
sudo systemctl disable nginx
```

阿里云解析里的 A 记录也可以删掉，避免域名继续指到这台机器。
