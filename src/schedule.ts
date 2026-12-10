import { fail } from './common.js';
export function timeRange(day:string, time:string, minutes:number, past = false) {
  const start = new Date(`${day}T${time}:00-05:00`);
  const end = new Date(start.getTime() + minutes * 60000);
  const clock = Number(time.slice(0,2))*60 + Number(time.slice(3));
  if (!Number.isFinite(+start) || start.toISOString().slice(0,10) !== day ||
      start.getUTCDay() === 0 || clock < 540 || clock + minutes > 1140 || clock % 15 !== 0 ||
      (!past && +start <= Date.now())) fail(400,'El turno debe comenzar en un intervalo de 15 minutos y caber de lunes a sábado, entre 09:00 y 19:00.');
  return [start,end];
}
