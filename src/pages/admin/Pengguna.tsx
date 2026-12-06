import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { PageHeader, StatCard } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Chip, Dropdown, IconAction, SearchField } from '../../components/ui/Dropdown'
import { Field, Input } from '../../components/ui/Form'
import { Fi } from '../../components/ui/Icon'
import { ConfirmDialog, Modal } from '../../components/ui/Overlay'
import { Avatar, Toast } from '../../components/ui/Misc'
import { cx } from '../../lib/cx'
import { useToast } from '../../lib/useToast'
import { addUser, getUsers, toggleUser, updateUser } from '../../services/api'
import { errMsg } from '../../services/http'
import type { Role, User } from '../../types'

/** password kosong → server membuat sandi sementara yang ditampilkan sekali */
const blank = { name: '', username: '', role: 'dokter' as Role, password: '' }
type RoleFilter = 'semua' | Role

export default function Pengguna() {
  const [users, setUsers] = useState<User[]>([])
  const [q, setQ] = useState('')
  const [role, setRole] = useState<RoleFilter>('semua')
  const [status, setStatus] = useState('Semua status')
  const [f, setF] = useState(blank)
  const [form, setForm] = useState<'add' | 'edit' | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [toggleOf, setToggleOf] = useState<User | null>(null)
  const [err, setErr] = useState('')
  const [pageErr, setPageErr] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [temp, setTemp] = useState<{ name: string; username: string; password: string } | null>(null)
  const toast = useToast()

  useEffect(() => {
    getUsers()
      .then(setUsers)
      .catch((e) => setPageErr(errMsg(e)))
      .finally(() => setLoaded(true))
  }, [])

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return users.filter(
      (u) =>
        (!s || u.name.toLowerCase().includes(s) || u.username.toLowerCase().includes(s)) &&
        (role === 'semua' || u.role === role) &&
        (status === 'Semua status' || u.status === status),
    )
  }, [users, q, role, status])

  const n = (r: RoleFilter) => users.filter((u) => r === 'semua' || u.role === r).length

  const openAdd = () => {
    setEditId(null)
    setF(blank)
    setErr('')
    setForm('add')
  }
  const openEdit = (u: User) => {
    setEditId(u.id)
    setF({ name: u.name, username: u.username, role: u.role, password: '' })
    setErr('')
    setForm('edit')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.name.trim() || !f.username.trim()) return setErr('Lengkapi kolom bertanda *.')
    if (f.password && f.password.length < 8) return setErr('Password minimal 8 karakter, atau kosongkan supaya sistem membuatnya.')
    setErr('')
    setBusy(true)
    try {
      const data = { name: f.name.trim(), username: f.username.trim(), role: f.role, ...(f.password ? { password: f.password } : {}) }
      if (editId) {
        const u = await updateUser(editId, data)
        setUsers((l) => l.map((x) => (x.id === editId ? u : x)))
        toast.fire(f.password ? 'Data pengguna diperbarui, password direset' : 'Data pengguna diperbarui')
      } else {
        const r = await addUser(data)
        setUsers((l) => [...l, r.user])
        if (r.tempPassword) setTemp({ name: r.user.name, username: r.user.username, password: r.tempPassword })
        else toast.fire(`${r.user.name} ditambahkan`)
      }
      setForm(null)
    } catch (x) {
      setErr(errMsg(x))
    } finally {
      setBusy(false)
    }
  }

  const doToggle = async () => {
    if (!toggleOf) return
    setBusy(true)
    setPageErr('')
    try {
      setUsers(await toggleUser(toggleOf.id))
      toast.fire(`${toggleOf.name} ${toggleOf.status === 'Aktif' ? 'dinonaktifkan' : 'diaktifkan'}`)
    } catch (x) {
      setPageErr(errMsg(x))
    } finally {
      setBusy(false)
      setToggleOf(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Kelola Pengguna"
        sub="Akun dokter dan admin yang bisa masuk ke PapScan."
        actions={
          <Button className="h-12 gap-2" onClick={openAdd}>
            <Fi name="user-add" size={16} /> Tambah pengguna
          </Button>
        }
      />
      {pageErr && (
        <p role="alert" className="mb-5 flex items-center gap-1.5 rounded-[14px] bg-danger-bg px-4 py-3 text-[14px] text-danger-fg">
          <Fi name="exclamation" size={13} /> {pageErr}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard accent icon="users-alt" label="Total pengguna" value={users.length} hint="Terdaftar di PapScan" />
        <StatCard icon="user-md" label="Dokter" value={n('dokter')} valueClass="text-primary" hint="Memeriksa & memverifikasi" />
        <StatCard icon="shield-check" iconTone="bg-violet-bg text-violet-fg" label="Admin" value={n('admin')} valueClass="text-violet-fg" hint="Mengelola model & akun" />
        <StatCard icon="user-slash" iconTone="bg-[#EEF0F4] text-ink-3" label="Nonaktif" value={users.filter((u) => u.status === 'Nonaktif').length} hint="Tidak bisa login" />
      </div>

      <section className="card mt-5 p-5">
        {/* toolbar: tab peran di kiri, pencarian + status di kanan */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" className="flex gap-1 rounded-pill bg-surface p-1">
            {(
              [
                ['semua', 'Semua', 'apps'],
                ['dokter', 'Dokter', 'user-md'],
                ['admin', 'Admin', 'shield-check'],
              ] as [RoleFilter, string, string][]
            ).map(([v, l, ic]) => (
              <button
                key={v}
                role="tab"
                aria-selected={role === v}
                onClick={() => setRole(v)}
                className={cx('inline-flex h-9 items-center gap-1.5 rounded-pill px-3.5 text-[13px] font-semibold transition', role === v ? 'bg-ink text-white shadow-card' : 'text-ink-2 hover:bg-white hover:text-ink')}
              >
                <Fi name={ic} size={12} />
                {l}
                <span className={cx('rounded-pill px-1.5 text-[11.5px]', role === v ? 'bg-white/15' : 'bg-[#E5E7EB]')}>{n(v)}</span>
              </button>
            ))}
          </div>
          <div className="flex w-full flex-wrap gap-2.5 sm:w-auto">
            <SearchField value={q} onChange={setQ} placeholder="Cari nama atau username…" className="min-w-0 flex-1 sm:w-[280px] sm:flex-none" />
            <Dropdown
              value={status}
              onChange={setStatus}
              icon="badge-check"
              align="right"
              className="w-[190px]"
              options={[
                { value: 'Semua status', label: 'Semua status', icon: 'apps' },
                { value: 'Aktif', label: 'Aktif', icon: 'check', tone: 'text-ok-fg', count: users.filter((u) => u.status === 'Aktif').length },
                { value: 'Nonaktif', label: 'Nonaktif', icon: 'user-slash', count: users.filter((u) => u.status === 'Nonaktif').length },
              ]}
            />
          </div>
        </div>
        {(q || status !== 'Semua status') && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
            <span>{rows.length} hasil</span>
            {q && (
              <Chip icon="search" onClear={() => setQ('')}>
                “{q}”
              </Chip>
            )}
            {status !== 'Semua status' && (
              <Chip icon="badge-check" onClear={() => setStatus('Semua status')}>
                {status}
              </Chip>
            )}
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Pengguna</th>
                <th>Peran</th>
                <th>Status</th>
                <th>Login terakhir</th>
                <th>Bergabung</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className={cx('transition-colors hover:bg-surface/70', u.status === 'Nonaktif' && 'opacity-60')}>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar initials={u.initials} tone={u.role === 'admin' ? 'violet' : 'blue'} size={38} />
                      <div>
                        <div className="font-semibold">{u.name}</div>
                        <div className="text-[13px] text-ink-3">@{u.username}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <Badge tone={u.role === 'admin' ? 'violet' : 'normal'} className="gap-1">
                      <Fi name={u.role === 'admin' ? 'shield-check' : 'user-md'} size={11} />
                      {u.role === 'admin' ? 'Admin' : 'Dokter'}
                    </Badge>
                  </td>
                  <td>
                    <span className={cx('inline-flex items-center gap-1.5 text-[13.5px] font-medium', u.status === 'Aktif' ? 'text-ok-fg' : 'text-ink-3')}>
                      <span className={cx('h-2 w-2 rounded-full', u.status === 'Aktif' ? 'bg-[#22C55E]' : 'bg-ink-4')} />
                      {u.status}
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-ink-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Fi name="clock" size={12} className="text-ink-4" />
                      {u.lastLogin || '—'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-ink-2">{u.since}</td>
                  <td>
                    <div className="flex justify-end gap-2">
                      <IconAction icon="pencil" label="Edit pengguna" tone="neutral" onClick={() => openEdit(u)} />
                      {u.status === 'Aktif' ? (
                        <IconAction icon="user-slash" label="Nonaktifkan" tone="danger" onClick={() => setToggleOf(u)} />
                      ) : (
                        <IconAction icon="user-check" label="Aktifkan" tone="ok" onClick={() => setToggleOf(u)} />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-ink-3">
                    {loaded ? 'Tidak ada pengguna yang cocok.' : 'Memuat…'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ===== Form tambah / edit (popup) ===== */}
      <Modal
        open={!!form}
        onClose={() => !busy && setForm(null)}
        icon={form === 'edit' ? 'user-pen' : 'user-add'}
        title={form === 'edit' ? 'Edit pengguna' : 'Tambah pengguna'}
        sub={form === 'edit' ? 'Ubah peran atau reset password pengguna.' : 'Akun baru langsung aktif dan bisa dipakai login.'}
      >
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama lengkap" required htmlFor="nm">
              <Input id="nm" placeholder="Contoh: dr. Sari Utami" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label="Username" required htmlFor="un">
              <Input id="un" placeholder="Untuk login" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
            </Field>
          </div>
          <div>
            <div className="label">
              Peran <span className="text-danger-fg">*</span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup">
              {(
                [
                  ['dokter', 'Dokter', 'user-md', 'Memeriksa pasien & memverifikasi hasil'],
                  ['admin', 'Admin', 'shield-check', 'Melatih ulang model & mengatur akun'],
                ] as [Role, string, string, string][]
              ).map(([v, l, ic, d]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={f.role === v}
                  onClick={() => setF({ ...f, role: v })}
                  className={cx(
                    'flex items-start gap-3 rounded-[16px] border p-3.5 text-left transition',
                    f.role === v ? 'border-primary bg-primary-soft/60 ring-4 ring-primary/10' : 'border-line hover:border-ink-4/60',
                  )}
                >
                  <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-[11px]', f.role === v ? 'bg-primary text-white' : 'bg-surface text-ink-3')}>
                    <Fi name={ic} size={15} />
                  </span>
                  <span>
                    <span className="block text-[14px] font-semibold text-ink">{l}</span>
                    <span className="block text-[12.5px] leading-snug text-ink-3">{d}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <Field
            label={editId ? 'Reset password (opsional)' : 'Password sementara (opsional)'}
            htmlFor="pw"
            hint={editId ? 'Minimal 8 karakter. Pengguna diminta mengganti saat login berikutnya.' : 'Kosongkan supaya sistem membuat password sementara. Pengguna diminta mengganti saat login pertama.'}
          >
            <Input id="pw" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </Field>
          {err && <p className="text-[13px] text-danger-fg">{err}</p>}
          <div className="flex justify-end gap-2.5 pt-1">
            <Button variant="outline" onClick={() => setForm(null)} disabled={busy}>
              Batal
            </Button>
            <Button type="submit" className="gap-2" disabled={busy}>
              <Fi name={busy ? 'spinner' : editId ? 'disk' : 'user-add'} size={14} className={busy ? 'spin' : undefined} />
              {editId ? 'Simpan perubahan' : 'Tambah pengguna'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!toggleOf}
        onClose={() => !busy && setToggleOf(null)}
        onConfirm={doToggle}
        busy={busy}
        icon={toggleOf?.status === 'Aktif' ? 'user-slash' : 'user-check'}
        tone={toggleOf?.status === 'Aktif' ? 'danger' : 'ok'}
        confirmVariant={toggleOf?.status === 'Aktif' ? 'danger' : 'primary'}
        title={toggleOf?.status === 'Aktif' ? `Nonaktifkan ${toggleOf?.name}?` : `Aktifkan ${toggleOf?.name}?`}
        sub={toggleOf?.status === 'Aktif' ? 'Pengguna tidak bisa login sampai diaktifkan lagi. Data pemeriksaannya tetap tersimpan.' : 'Pengguna bisa login kembali dengan akunnya.'}
        confirmLabel={toggleOf?.status === 'Aktif' ? 'Ya, nonaktifkan' : 'Ya, aktifkan'}
      />

      {/* sandi sementara dari server hanya dikirim sekali */}
      <Modal
        open={!!temp}
        onClose={() => setTemp(null)}
        icon="key"
        tone="ok"
        title={`${temp?.name ?? ''} ditambahkan`}
        sub="Berikan password sementara ini ke pengguna. Password hanya tampil sekali dan wajib diganti saat login pertama."
        footer={<Button onClick={() => setTemp(null)}>Selesai</Button>}
      >
        {temp && (
          <div className="space-y-2 rounded-[16px] bg-surface p-4 text-[14px]">
            <div className="flex justify-between gap-3">
              <span className="text-ink-3">Username</span>
              <b className="font-semibold">{temp.username}</b>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-3">Password sementara</span>
              <span className="flex items-center gap-2">
                <code className="rounded-[8px] bg-white px-2 py-1 font-mono text-[15px] font-semibold text-ink">{temp.password}</code>
                <IconAction icon="copy" label="Salin password" tone="neutral" onClick={() => navigator.clipboard?.writeText(temp.password).then(() => toast.fire('Password disalin'))} />
              </span>
            </div>
          </div>
        )}
      </Modal>
      <Toast show={toast.show}>{toast.msg}</Toast>
    </>
  )
}
