智慧农业信息管理平台　Windows x64 便携版

完整解压到可写目录（例如 D:\Agri），双击 Start.bat。请勿直接在压缩包里运行。
首次启动建立本机专用数据库，稍后自动打开登录页。启动窗口会显示实际地址。
无需安装 Node.js、MySQL 或 Docker，无需导入 SQL 或填写 .env。
系统要求 Windows 10/11 x64。若提示缺少 VC++ 运行库，请安装微软 x64 运行库后重试。
https://aka.ms/vs/17/release/vc_redist.x64.exe

普通用户　user1    初始密码 User@123456
管理员　　admin    初始密码 Admin@123456
请及时更改初始密码。管理员首次登录需要改密。仅限本机演示使用。
停止时请回到启动窗口按回车键，等窗口关闭。只关闭网页不会停止服务。

每个 Windows 用户有一套独立数据。默认数据目录为 %LOCALAPPDATA%\SmartAgriculture\v2
关闭程序后可备份整个目录，包含本地数据库及密钥，请勿分享该目录。
移动程序或解压新副本会沿用上述数据。不要手动删除其中的文件。
程序目录下可能产生访问日志。分发时请使用原始 ZIP。

项目 https://github.com/Suwa-Yuzuki/smart-agriculture
Node.js 许可见 runtime/NODE-LICENSE。MySQL Community Server 许可见 runtime/mysql/LICENSE。
对应 MySQL 源代码见同版本发布页及 https://cdn.mysql.com/Downloads/MySQL-26.10/mysql-26.10.0.tar.gz
