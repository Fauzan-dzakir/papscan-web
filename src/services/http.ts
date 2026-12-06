/** Pembantu fetch ke backend PapScan. Login memakai cookie HttpOnly, jadi tidak ada token di sini. */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

/** Event yang dikirim saat server membalas 401 (sesi habis / belum login). Didengarkan AuthContext. */
export const SESSION_EXPIRED = 'papscan:sesi-berakhir'

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData
  let res: Response
  try {
    res = await fetch(path, {
      credentials: 'same-origin',
      ...init,
      headers: { ...(init.body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    })
  } catch {
    throw new ApiError(0, 'Server tidak bisa dihubungi. Pastikan backend PapScan menyala.')
  }
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED))
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = typeof data?.detail === 'string' ? data.detail : null
    if (detail) throw new ApiError(res.status, detail)
    if (res.status >= 500) throw new ApiError(res.status, `Server tidak merespons dengan benar (${res.status}). Pastikan backend PapScan menyala.`)
    throw new ApiError(res.status, `Permintaan gagal (${res.status})`)
  }
  return data as T
}

export const send = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
})

/** Pesan error untuk ditampilkan ke pengguna. */
export const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Terjadi kesalahan. Coba lagi.')
