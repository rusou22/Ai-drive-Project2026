import { chatPool as pool } from './chatPool';
// 決まった順で5つの番号を試す。主キーとON CONFLICTでプロセスをまたいで競合を解決。
export async function acquireGlobalSeat(owner:string){
  for(let slot=1;slot<=5;slot++){
    const result=await pool.query("INSERT INTO chat_global_seats(slot,owner,until_at) VALUES ($1,$2,clock_timestamp()+interval '45 seconds') ON CONFLICT(slot) DO UPDATE SET owner=excluded.owner,until_at=excluded.until_at WHERE chat_global_seats.until_at<=clock_timestamp() RETURNING slot",[slot,owner]);
    if(result.rowCount)return true;
  }
  return false;
}
export async function releaseGlobalSeat(owner:string){
  await pool.query('DELETE FROM chat_global_seats WHERE owner=$1',[owner]);
}
