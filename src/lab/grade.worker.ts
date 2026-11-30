// Web Worker penilai: menjalankan simulasi uji di luar thread UI.
import { gradeChallenge, type Submission } from '../core/grade';

interface Req {
  id: number;
  challengeId: string;
  sub: Submission;
}

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, challengeId, sub } = e.data;
  try {
    const result = gradeChallenge(challengeId, sub);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
