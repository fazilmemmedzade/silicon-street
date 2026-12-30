/** İki server: hər birinin öz canlı kanalı var. */
export const SERVER_IDS = [1, 2];
export const SERVER_CAPACITY = 20;
const KEY = 'silicon-server';

export function getServerId(): number {
  try {
    return localStorage.getItem(KEY) === '2' ? 2 : 1;
  } catch {
    return 1;
  }
}

export function setServerId(id: number): void {
  try {
    localStorage.setItem(KEY, String(id));
  } catch {
    // yaddaş bağlıdırsa Server 1 qalır
  }
}
