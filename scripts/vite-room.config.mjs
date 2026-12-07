// 仅预扫描多人入口，避免其他旧游戏脚本影响房间开发服务启动。
export default { optimizeDeps: { entries: ['metro_wander/room_battle.html'] } };
