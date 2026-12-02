export async function fetchUsdCad(fetcher = fetch) {
  const response = await fetcher('https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1', { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('加拿大央行汇率请求失败');
  const data = await response.json();
  const observation = data.observations?.at(-1);
  const value = observation?.FXUSDCAD?.v;
  if (!/^\d+(?:\.\d+)?$/.test(String(value)) || Number(value) <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(observation.d)) throw new Error('加拿大央行汇率数据无效');
  return { usdCad: String(value), date: observation.d, source: 'Valet' };
}
