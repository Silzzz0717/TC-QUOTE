async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body != null && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api${path}`, { ...options, headers });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '请求失败');
  return data as T;
}

export const api = {
  list: () => request<any[]>('/quotes'),
  save: (quote: any) => request<any>('/quotes', { method: 'POST', body: JSON.stringify(quote) }),
  deleteQuote: (id: string) => request<{ deleted: boolean }>(`/quotes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  outcome: (id: string, value: string | null) => request<any>(`/quotes/${encodeURIComponent(id)}/outcome`, { method: 'PATCH', body: JSON.stringify({ outcome: value }) }),
  fetchRate: () => request<any>('/rate'),
  async downloadPdf(id: string, suggestedName: string): Promise<'saved' | 'downloaded' | 'cancelled'> {
    if (window.showSaveFilePicker) {
      let handle: FileSystemFileHandle | undefined;
      try {
        handle = await window.showSaveFilePicker({
          id: 'quote-pdf',
          suggestedName,
          types: [{ description: 'PDF 文件', accept: { 'application/pdf': ['.pdf'] } }],
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
        if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error;
      }
      if (handle) {
        const response = await fetch(`/api/quotes/${encodeURIComponent(id)}/pdf`);
        if (!response.ok) throw new Error('PDF 下载失败');
        const writable = await handle.createWritable();
        try {
          await writable.write(await response.blob());
          await writable.close();
        } catch (error) {
          await writable.abort().catch(() => {});
          throw error;
        }
        return 'saved';
      }
    }
    const response = await fetch(`/api/quotes/${encodeURIComponent(id)}/pdf`);
    if (!response.ok) throw new Error('PDF 下载失败');
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    const encodedName = response.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''([^;]+)/)?.[1];
    link.download = encodedName ? decodeURIComponent(encodedName) : 'quote.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  },
  async exportBackup() {
    const data = await request<any>('/backup');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `freight-quotes-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  async restoreBackup(file: File) {
    let data: any;
    try { data = JSON.parse(await file.text()); } catch { throw new Error('备份文件不是有效的 JSON'); }
    return request<{ count: number; safetyBackup: string }>('/backup/restore', { method: 'POST', body: JSON.stringify(data) });
  },
};
