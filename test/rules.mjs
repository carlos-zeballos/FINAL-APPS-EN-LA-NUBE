import { test } from 'node:test';
import assert from 'node:assert/strict';
import { due } from '../dist/common.js';
import { timeRange } from '../dist/schedule.js';

test('anticipo entero con redondeo al céntimo más cercano', () => {
  assert.equal(due(8903),1781);
  assert.equal(due(8902),1780);
  assert.equal(due(14500),2900);
});
test('hora de Lima, domingo cerrado y cita termina dentro de atención',()=>{
  assert.throws(()=>timeRange('2030-01-06','09:00',60,true));
  assert.throws(()=>timeRange('2030-01-07','08:45',60,true));
  assert.throws(()=>timeRange('2030-01-07','18:15',60,true));
  assert.throws(()=>timeRange('2030-02-30','09:00',60,true));
  assert.throws(()=>timeRange('2030-01-07','09:10',60,true));
  assert.deepEqual(timeRange('2030-01-07','18:00',60,true).map(d=>d.toISOString()),
    ['2030-01-07T23:00:00.000Z','2030-01-08T00:00:00.000Z']);
});
