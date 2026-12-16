# 麻薯沙盒 MochiSandbox

基于 **Sandboxie-Plus** 的隐私隔离沙盒：把软件拖进去运行，盒子里看到的是**随机、用完即弃**的机器身份，真实系统不被触碰。

> 独立产品，**不是**麻薯隔绝浏览器（MochiBrowser），也不是 MochiMind 的更新。

<p align="center"><img src="assets/mascot/xianing.png" width="230" alt="看板娘 匣宁" /></p>

看板娘「**匣宁**」（匣=盒，宁=安宁）——裹着半透明护罩，守着封存好的小麻薯。

<p align="center">
  <img src="assets/mascot/wave.png" width="90" alt="挥手" />
  <img src="assets/mascot/thumbsup.png" width="90" alt="竖拇指" />
  <img src="assets/mascot/seal.png" width="90" alt="封存" />
  <img src="assets/mascot/curious.png" width="90" alt="疑惑" />
  <img src="assets/mascot/surprise.png" width="90" alt="吃惊" />
  <img src="assets/mascot/sleep.png" width="90" alt="睡觉" />
</p>

## 它解决什么

很多桌面软件会读取机器的稳定标识（MachineGuid、计算机名、Windows 安装信息等）来“认出这台电脑”，卸载重装也认得出，并可能回传。麻薯沙盒让这些软件在一个隔离盒子里运行：

- 启动前，往盒子的**虚拟注册表**写入随机身份——盒子里的软件读到的是假值；
- **真实系统的注册表一个字都不改**（Sandboxie 写时复制）；
- 盒子一重置，假身份随之消失，下次再进是另一套随机身份 → 软件无法把两次运行关联到同一台机器。

我们**不注入 DLL、不打补丁、不对抗任何检测系统**。隔离完全由 Sandboxie 的虚拟化提供。

## 覆盖范围（诚实边界）

| 能覆盖（注册表可见） | 覆盖不了（不走注册表，本工具不碰） |
|---|---|
| MachineGuid | 网卡 MAC |
| 计算机名 | 主板 / BIOS 序列号（SMBIOS） |
| Windows 安装日期、ProductId | CPUID |
| 区域语言（可扩展） | 显卡实际渲染结果 |

需要真正不同硬件身份的场景，请用真虚拟机。本工具的定位是**日常隐私隔离**，不是对抗检测。

## 用途

适用：隐私保护、把可疑软件关进沙盒、在不同身份下测试自己的软件。
**不适用**：绕过游戏反作弊、重置试用期/绕过授权、批量注册账号——这些不在本项目范围内。

## 运行

1. 先安装 [Sandboxie-Plus](https://sandboxie-plus.com/)。
2. `npm install && npm start`。
3. 把 `.exe` 拖进窗口；用完点「重置盒子」清空假身份。

无需安装 Sandboxie 即可跑逻辑测试：`npm test`。

## Mochi 系列

- [MochiMind](https://mochimind.cc/)
- [MochiPrint 魔法画板](https://canvas.mochimind.cc/intro/)
- [MochiBrowser 麻薯隔绝浏览器](https://mochimind.cc/browser/)
- [MochiGit](https://mochimind.cc/git/)
- [MochiManage 手机空间管家](https://mochimind.cc/manage/)
- [MochiRoute](https://mochimind.cc/route/)

## 支持与联系

- 打赏作者：<https://mochimind.cc/#support>
- 联系邮箱：2061311947liu@gmail.com

## 许可

本项目以 **GPLv3** 发布（Sandboxie-Plus 为 GPLv3，衍生使用需随之开源）。发布安装包时附带完整源码。
