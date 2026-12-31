import { invoke, listen, getCurrentWindow } from '@vein-apps/api';

interface NoteEntry {
  path: string;
  title: string;
  bytes: number;
  updated_at: string;
}

export async function bootstrapNotesUi() {
  const notes = await invoke<NoteEntry[]>('list_notes');
  console.log('초기 로드된 노트:', notes.length);

  await listen<NoteEntry>('note:saved', (event) => {
    console.log('다른 윈도우 또는 백엔드에서 노트 저장됨:', event.payload.path);
  });

  await getCurrentWindow('main').setTitle(`Vein Notes (${notes.length}개 문서)`);
}
