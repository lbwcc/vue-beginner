// 浏览器定位拿到的是 WGS-84 坐标，高德接口需要 GCJ-02，先做一次转换再逆地理编码。

const PI = Math.PI;
const AXIS_A = 6378245.0;
const EE = 0.00669342162296594323;

function transformLat(x, y) {
  let ret =
    -100.0 +
    2.0 * x +
    3.0 * y +
    0.2 * y * y +
    0.1 * x * y +
    0.2 * Math.sqrt(Math.abs(x));
  ret +=
    ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) /
    3.0;
  ret +=
    ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
  ret +=
    ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) *
      2.0) /
    3.0;
  return ret;
}

function transformLng(x, y) {
  let ret =
    300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret +=
    ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) /
    3.0;
  ret +=
    ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
  ret +=
    ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) *
      2.0) /
    3.0;
  return ret;
}

function outOfChina(lng, lat) {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

export function wgs84ToGcj02(lng, lat) {
  if (outOfChina(lng, lat)) return [lng, lat];
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((AXIS_A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((AXIS_A / sqrtMagic) * Math.cos(radLat) * PI);
  return [lng + dLng, lat + dLat];
}

// 高德返回的空字段有时是 [] 而不是 ""，统一成字符串
const asText = (value) => (typeof value === "string" ? value.trim() : "");

export function getAmapKey() {
  return String(
    import.meta.env.VITE_AMAP_API_KEY || import.meta.env.VITE_AMAP_KEY || "",
  ).trim();
}

// 逆地理编码：经纬度（GCJ-02）→ 地名，失败返回空字符串
export async function reverseGeocodeName(lng, lat) {
  const key = getAmapKey();
  if (!key) {
    console.error("高德API密钥未配置，请检查环境变量 VITE_AMAP_API_KEY");
    return "";
  }
  try {
    const res = await fetch(
      `https://restapi.amap.com/v3/geocode/regeo?location=${lng},${lat}&key=${key}&radius=1000&extensions=base`,
    );
    const data = await res.json();
    if (data?.status !== "1" || !data.regeocode) {
      console.error("高德逆地理编码失败", data);
      return "";
    }
    const comp = data.regeocode.addressComponent || {};
    return (
      asText(comp.district) || asText(comp.city) || asText(comp.province) || ""
    );
  } catch (error) {
    console.error("高德逆地理编码请求异常", error);
    return "";
  }
}
