// 수 읽기를 화면과 다른 스레드에서 한다
import { think } from './ai.js';

self.onmessage = ({ data }) => self.postMessage({ id: data.id, move: think(data).move });
