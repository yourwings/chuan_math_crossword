import { selectedCity } from './city.mjs';
import { chengduData } from './data/chengdu-network.mjs';
import { network } from './data/beijing-network.mjs';

// 所有地图换乘站自动入牌。仅需手动维护原有的单线地标。
const landmarks = new Set([
  '天安门东', '天安门西', '北京站', '北宫门', '圆明园', '北京大学东门',
  '动物园', '天坛东门', '北海北', '什刹海', '中国美术馆', '金台夕照'
]);
const lines = network.lines.map(({ id, name, stations }) => ({
  id, name: typeof id === 'number' ? id + '号线' : name, stops: stations.map(s => s.name)
}));
// 高德示意图不包含亦庄 T1。仅供单人模式，按京港地铁站间距表补充。
lines.push({ id: 'yzt1', name: '亦庄T1线', stops: [
  '定海园', '定海园西', '经海一路', '亦创会展中心', '荣昌东街', '亦庄同仁', '鹿圈东',
  '泰河路', '九号村', '四海庄', '太和桥北', '瑞合庄', '融兴街', '屈庄'
] });
lines.sort((a, b) => Number(typeof a.id === 'string') - Number(typeof b.id === 'string'));
const stationLines = new Map();
for (const { id, stops } of lines) {
  for (const name of stops) {
    if (!stationLines.has(name)) stationLines.set(name, []);
    stationLines.get(name).push(id);
  }
}
const beijingData = {
  lines: lines.map(({ id, name }) => ({ id, name })),
  stations: Array.from(stationLines, ([name, lines]) => ({
    name, lines, istransfer: Number(lines.length > 1),
    cardmode: Number(landmarks.has(name) || lines.filter(id => id !== 'yzt1').length > 1)
  }))
};

// 服务端显式按房间选择，浏览器根据大厅链接选择。
export function getMetroData(city) {
  return city === 'chengdu' ? chengduData : beijingData;
}
const metroData = getMetroData(selectedCity);

// 获取两个站点之间是否直接相连
function areStationsConnected(station1, station2) {
  // 获取站点对象
  const station1Obj = metroData.stations.find(s => s.name === station1);
  const station2Obj = metroData.stations.find(s => s.name === station2);
  
  if (!station1Obj || !station2Obj) return false;
  
  // 检查两站是否有共同线路
  for (const line1 of station1Obj.lines) {
    if (station2Obj.lines.includes(line1)) {
      // 有共同线路，还需要检查是否相邻
      // 这里简化处理，假设有共同线路的站点可能相连
      // 实际应用中需要完整的线路站点顺序数据
      return true;
    }
  }
  
  return false;
}

// 获取与指定站点直接相连的所有站点
function getConnectedStations(stationName) {
  const station = metroData.stations.find(s => s.name === stationName);
  if (!station) return [];
  
  // 获取该站点所在的所有线路
  const stationLines = station.lines;
  
  // 查找同线路的相邻站点
  // 注意：这里是简化实现，实际应用中需要完整的线路站点顺序数据
  const connectedStations = [];
  
  metroData.stations.forEach(s => {
    if (s.name !== stationName) {
      // 检查是否有共同线路
      for (const line of stationLines) {
        if (s.lines.includes(line)) {
          // 有共同线路，假设可能相连
          // 实际应用中需要检查是否相邻
          connectedStations.push(s.name);
          break;
        }
      }
    }
  });
  
  return connectedStations;
}

// 导出模块
export { metroData, areStationsConnected, getConnectedStations };