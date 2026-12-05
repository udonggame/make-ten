import '../../src/directions/core.js';
const { validateRounds, totalOf, scoreOf, sortRecords, qualifies } = globalThis.DirectionGameCore;
const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
export function createDirectionHandler(storeFactory) {
  return async request => {
    if (!['GET', 'POST'].includes(request.method)) return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, POST' } });
    try {
      let submission;
      if (request.method === 'POST') {
        const origin = request.headers.get('origin');
        if (origin && origin !== new URL(request.url).origin) return reply({ error: '허용되지 않은 요청입니다.' }, 403);
        if (!request.headers.get('content-type')?.includes('application/json')) return reply({ error: 'JSON 형식이 필요합니다.' }, 415);
        const raw = await request.text();
        if (raw.length > 16384) return reply({ error: '요청이 너무 큽니다.' }, 413);
        try { submission = JSON.parse(raw); } catch { return reply({ error: '요청 형식이 올바르지 않습니다.' }, 400); }
        if (!submission || typeof submission !== 'object') return reply({ error: '요청 형식이 올바르지 않습니다.' }, 400);
        const { id, rounds } = submission;
        const name = typeof submission.name === 'string' ? submission.name.normalize('NFKC').trim().replace(/\s+/g, ' ') : '';
        if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(id) || !name || [...name].length > 16 || /[\p{Cc}\p{Cf}]/u.test(name)) return reply({ error: '이름을 1~16자로 입력해주세요.' }, 400);
        if (!validateRounds(rounds)) return reply({ error: '성공한 다섯 번의 반응시간이 필요합니다.' }, 400);
        const totalMs = totalOf(rounds);
        submission = { id, name, rounds: rounds.map(({ direction, input, reactionMs }) => ({ direction, input, reactionMs })), totalMs, score: scoreOf(totalMs), createdAt: Date.now() };
      }
      const store = storeFactory();
      for (let attempt = 0; attempt < 8; attempt++) {
        const entry = await store.getWithMetadata('top-ten', { type: 'json', consistency: 'strong' });
        const records = sortRecords(entry?.data || []);
        if (request.method === 'GET') return reply({ records });
        if (records.some(record => record.id === submission.id)) return reply({ records, ranked: true });
        if (!qualifies(records, submission.totalMs)) return reply({ records, ranked: false });
        const updated = sortRecords([...records, submission]);
        const { modified } = await store.setJSON('top-ten', updated, entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true });
        if (modified) return reply({ records: updated, ranked: true });
      }
      return reply({ error: '기록 등록이 몰리고 있습니다. 잠시 후 다시 눌러주세요.' }, 503);
    } catch (error) {
      console.error('Direction leaderboard failed:', error?.name || 'Unknown error');
      return reply({ error: '기록 서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.' }, 503);
    }
  };
}
