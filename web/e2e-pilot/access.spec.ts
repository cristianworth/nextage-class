import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const TEACHER = '11111111-1111-4111-8111-111111111111'
const STUDENT = '22222222-2222-4222-8222-222222222222'
const PASSWORD = 'A fictitious password 2026!'
const person = {
  id: 'student-example',
  name: 'Aluno Exemplo',
  level: 'A1',
  startDate: '2026-10-01',
  phone: '',
  occupation: '',
  interests: '',
  meetingUrl: '',
  createdAt: '2026-10-25T12:00:00Z',
}

function authUser(id: string) {
  return {
    id,
    aud: 'authenticated',
    role: 'authenticated',
    email: id === TEACHER ? 'teacher@example.test' : 'student@example.test',
    app_metadata: {},
    user_metadata: { role: 'teacher' },
    created_at: '2026-10-25T12:00:00Z',
  }
}
function authSession(id: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return {
    access_token: `${encode({ alg: 'ES256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp })}.test-signature`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    refresh_token: `test-refresh-${id}`,
    user: authUser(id),
  }
}
function profile(id: string) {
  return {
    userId: id,
    displayName: id === TEACHER ? 'Professora Exemplo' : 'Aluno Exemplo',
    role: id === TEACHER ? 'teacher' : 'student',
    studentId: id === TEACHER ? null : person.id,
  }
}
async function mockServices(
  page: Page,
  options: { loginFails?: boolean; unlinked?: boolean } = {},
) {
  const calls = { passwords: [] as string[], recovered: [] as string[], invites: 0, refreshes: 0 }
  let current = TEACHER
  await page.route('https://auth.nextage.test/auth/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const body =
      request.method() === 'POST' || request.method() === 'PUT' ? request.postDataJSON() : {}
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (url.pathname.endsWith('/token')) {
      if (url.searchParams.get('grant_type') === 'refresh_token') calls.refreshes++
      if (options.loginFails)
        return route.fulfill({
          status: 400,
          headers,
          json: { error_code: 'invalid_credentials', msg: 'PRIVATE PROVIDER DETAIL' },
        })
      if (body?.email) current = body.email.startsWith('student') ? STUDENT : TEACHER
      return route.fulfill({ headers, json: authSession(current) })
    }
    if (url.pathname.endsWith('/recover')) {
      calls.recovered.push(body.email)
      return route.fulfill({ headers, json: {} })
    }
    if (url.pathname.endsWith('/logout')) return route.fulfill({ status: 204, headers })
    if (url.pathname.endsWith('/user')) {
      const token = request.headers().authorization ?? ''
      if (token.startsWith('Bearer '))
        current = JSON.parse(Buffer.from(token.slice(7).split('.')[1], 'base64url').toString()).sub
      if (request.method() === 'PUT') calls.passwords.push(body.password)
      return route.fulfill({ headers, json: authUser(current) })
    }
    return route.fulfill({ status: 404, headers, json: {} })
  })
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/session') {
      const bearer = route.request().headers().authorization!.slice(7)
      const id = JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url').toString()).sub
      return route.fulfill(options.unlinked ? { status: 403, json: {} } : { json: profile(id) })
    }
    if (path === '/api/students') return route.fulfill({ json: [person] })
    if (path === '/api/books') return route.fulfill({ json: [] })
    if (path === '/api/catalog') return route.fulfill({ json: { books: [], materials: [] } })
    if (path === '/api/lesson-records') return route.fulfill({ json: [] })
    if (path === '/api/student/overview')
      return route.fulfill({
        json: {
          student: { id: person.id, name: person.name, level: person.level },
          meetingUrl: '',
          upcoming: [],
          history: [],
          pendingHomework: [],
        },
      })
    if (path === '/api/student/library')
      return route.fulfill({
        json: { level: 'A1', sequences: [], materials: [], primary: { status: 'unassigned' } },
      })
    if (path === '/api/student/requests') return route.fulfill({ json: [] })
    if (path === '/api/student/requests/availability') return route.fulfill({ json: [10, 11] })
    if (path === '/api/invitations') return route.fulfill({ json: [] })
    if (path.endsWith('/invitation')) calls.invites++
    return route.fulfill({ status: 404, json: {} })
  })
  return calls
}
async function login(page: Page, role = 'teacher') {
  await page.getByLabel('E-mail', { exact: false }).fill(`${role}@example.test`)
  await page.getByLabel('Senha', { exact: false }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}
async function assertFits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

test('modal restores focus and only closes for backdrop clicks', async ({ page }) => {
  await mockServices(page)
  await page.goto('/')
  await login(page)
  const trigger = page.getByRole('button', { name: 'Novo aluno' })
  const dialog = page.getByRole('dialog')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()

  await trigger.click()
  await dialog.getByLabel('Nome do aluno').click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Fechar' }).click()
  await expect(trigger).toBeFocused()

  await trigger.click()
  const bounds = (await dialog.boundingBox())!
  await page.mouse.click(bounds.x - 5, bounds.y - 5)
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('catalog forms wait for confirmation and preserve their fields for retry', async ({
  page,
}) => {
  await mockServices(page)
  const book = {
    id: 'book-example',
    title: 'Viagens',
    levels: ['A1'],
    createdAt: person.createdAt,
    updatedAt: person.createdAt,
  }
  const material = {
    id: 'material-example',
    title: 'Chegadas',
    content: 'Texto próprio',
    level: 'A1',
    levels: ['A1'],
    createdAt: person.createdAt,
    updatedAt: person.createdAt,
  }
  let bookCalls = 0
  let materialCalls = 0
  let releaseBook!: () => void
  let releaseMaterial!: () => void
  const bookGate = new Promise<void>((resolve) => {
    releaseBook = resolve
  })
  const materialGate = new Promise<void>((resolve) => {
    releaseMaterial = resolve
  })
  await page.route('**/api/books', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] })
    bookCalls++
    if (bookCalls === 1) {
      await bookGate
      return route.fulfill({ status: 503, json: {} })
    }
    return route.fulfill({ status: 201, json: book })
  })
  await page.route('**/api/materials', async (route) => {
    materialCalls++
    if (materialCalls === 1) {
      await materialGate
      return route.fulfill({ status: 503, json: {} })
    }
    return route.fulfill({ status: 201, json: material })
  })
  await page.goto('/')
  await login(page)
  await page
    .getByRole('navigation', { name: 'Área da professora' })
    .getByRole('button', { name: 'Acervo', exact: true })
    .click()
  await page.getByRole('button', { name: 'Nova sequência', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Título da sequência').fill(book.title)
  await dialog.getByRole('checkbox', { name: 'A1', exact: true }).check()
  await dialog.getByRole('button', { name: 'Salvar sequência', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Salvando…' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Cancelar', exact: true })).toBeDisabled()
  await dialog.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit())
  expect(bookCalls).toBe(1)
  releaseBook()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByLabel('Título da sequência')).toHaveValue(book.title)
  await dialog.getByRole('button', { name: 'Salvar sequência', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(bookCalls).toBe(2)
  await page.getByRole('button', { name: 'Novo material', exact: true }).click()
  await dialog.getByLabel('Título', { exact: false }).first().fill(material.title)
  await dialog.getByRole('checkbox', { name: 'A1', exact: true }).check()
  await dialog.getByLabel(/^Conteúdo do material/).fill(material.content)
  await dialog.getByRole('button', { name: 'Salvar material', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Salvando…' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: 'Cancelar', exact: true })).toBeDisabled()
  releaseMaterial()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByLabel(/^Conteúdo do material/)).toHaveValue(material.content)
  await dialog.getByRole('button', { name: 'Salvar material', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: material.title, exact: true })).toBeVisible()
  expect(materialCalls).toBe(2)
})

test('student editing preserves the form on failure and reloads the confirmed server data', async ({
  page,
}) => {
  const calls = await mockServices(page)
  let saved = { ...person }
  let attempts = 0
  await page.route('**/api/students', (route) => route.fulfill({ json: [saved] }))
  await page.route(`**/api/students/${person.id}`, async (route) => {
    expect(route.request().method()).toBe('PUT')
    attempts++
    if (attempts === 1) return route.fulfill({ status: 503, json: {} })
    saved = { ...saved, ...route.request().postDataJSON() }
    return route.fulfill({ json: saved })
  })
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: `Editar ${person.name}`, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Nome do aluno')).toHaveValue(person.name)
  await expect(dialog.getByLabel('Sequência principal')).toHaveValue('')
  await dialog.getByLabel('Nome do aluno').fill('Aluno Atualizado')
  await dialog.getByRole('combobox', { name: 'Nível', exact: true }).selectOption('B1')
  await dialog.getByRole('button', { name: 'Salvar alterações', exact: true }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByLabel('Nome do aluno')).toHaveValue('Aluno Atualizado')
  await expect(page.getByRole('heading', { name: person.name, exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Salvar alterações', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Aluno Atualizado', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Aluno Atualizado', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Editar Aluno Atualizado', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Nível', exact: true })).toHaveValue('B1')
  expect(saved.id).toBe(person.id)
  expect(saved.createdAt).toBe(person.createdAt)
  expect(calls.invites).toBe(0)
})

test('editing retries an expired token once with the same method and student', async ({ page }) => {
  const calls = await mockServices(page)
  const methods: string[] = []
  await page.route(`**/api/students/${person.id}`, (route) => {
    methods.push(route.request().method())
    return route.fulfill(
      methods.length === 1
        ? { status: 401, json: {} }
        : { json: { ...person, ...route.request().postDataJSON() } },
    )
  })
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: `Editar ${person.name}`, exact: true }).click()
  await page.getByLabel('Nome do aluno').fill('Nome renovado')
  await page.getByRole('button', { name: 'Salvar alterações', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Nome renovado', exact: true })).toBeVisible()
  expect(methods).toEqual(['PUT', 'PUT'])
  expect(calls.refreshes).toBe(1)
})

test('login errors are friendly; recovery does not confirm an account exists', async ({ page }) => {
  const calls = await mockServices(page, { loginFails: true })
  await page.goto('/')
  await login(page)
  await expect(page.getByRole('alert')).toContainText('Confira o e-mail e a senha')
  await expect(page.getByText('PRIVATE PROVIDER DETAIL')).toHaveCount(0)
  await page.getByRole('button', { name: 'Esqueci minha senha' }).click()
  await page.getByLabel('E-mail').fill('unknown@example.test')
  await page.getByRole('button', { name: 'Solicitar recuperação', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Se houver uma conta')
  expect(calls.recovered).toEqual(['unknown@example.test'])
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Recupere seu acesso' })).toBeVisible()
})

for (const failure of ['network', 'unavailable', 'rate-limit'] as const) {
  test(`Auth ${failure} is distinguished from rejected credentials during login and recovery`, async ({
    page,
  }) => {
    await mockServices(page)
    await page.route('https://auth.nextage.test/auth/v1/**', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fallback()
      const path = new URL(route.request().url()).pathname
      if (!path.endsWith('/token') && !path.endsWith('/recover')) return route.fallback()
      if (failure === 'network') return route.abort('failed')
      return route.fulfill({
        status: failure === 'rate-limit' ? 429 : 503,
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: {
          error_code: failure === 'rate-limit' ? 'over_request_rate_limit' : 'unexpected_failure',
          msg: 'PRIVATE PROVIDER DETAIL',
        },
      })
    })
    const expected =
      failure === 'rate-limit'
        ? 'Muitas tentativas de acesso'
        : 'O serviço de acesso está indisponível'
    await page.goto('/')
    await login(page)
    await expect(page.getByRole('alert')).toContainText(expected)
    await expect(page.getByRole('alert')).not.toContainText('Confira o e-mail e a senha')
    await expect(page.getByText('PRIVATE PROVIDER DETAIL')).toHaveCount(0)
    await page.getByRole('button', { name: 'Esqueci minha senha' }).click()
    await page.getByLabel('E-mail').fill('teacher@example.test')
    await page.getByRole('button', { name: 'Solicitar recuperação', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText(expected)
    await expect(page.getByText('Se houver uma conta', { exact: false })).toHaveCount(0)
    await expect(page.getByText('PRIVATE PROVIDER DETAIL')).toHaveCount(0)
  })
}

test('server role controls the screen, signout removes forms and persisted context', async ({
  page,
}) => {
  await mockServices(page)
  await page.goto('/')
  await login(page)
  await expect(page.getByRole('heading', { name: 'Seus alunos' })).toBeVisible()
  await page.getByRole('button', { name: 'Novo aluno' }).click()
  await page.getByLabel('Nome do aluno').fill('Unsaved private context')
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Entre no seu espaço' })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('nextage-class:pilot-auth'))).toBeNull()
  await login(page, 'student')
  await expect(page.getByRole('region', { name: 'Área do aluno' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Novo aluno' })).toHaveCount(0)
  await expect(page.getByText('Unsaved private context')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Área do aluno' })).toBeVisible()
})

test('an authenticated identity without an active link stays outside the application', async ({
  page,
}) => {
  await mockServices(page, { unlinked: true })
  await page.goto('/')
  await login(page)
  await expect(page.getByRole('alert')).toContainText('ainda não está vinculado')
  await expect(page.getByRole('button', { name: 'Novo aluno' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible()
})

test('student overview preserves access and allows retry when the service fails', async ({
  page,
}) => {
  await mockServices(page)
  let calls = 0
  await page.route('**/api/student/overview', async (route) => {
    calls++
    if (calls === 1) return route.fulfill({ status: 503, json: {} })
    return route.fulfill({
      json: {
        student: { id: person.id, name: person.name, level: person.level },
        meetingUrl: '',
        upcoming: [],
        history: [],
        pendingHomework: [],
      },
    })
  })
  await page.goto('/')
  await login(page, 'student')
  await expect(page.getByRole('alert')).toContainText('Não foi possível concluir a operação. Tente novamente.')
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByRole('region', { name: 'Área do aluno' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Meu acervo' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Solicitações' })).toBeVisible()
})

test('history keeps long record content inside its card', async ({ page }) => {
  await mockServices(page)
  const longText = 'A'.repeat(320)
  const entry = {
    id: 'record-long',
    revision: 1,
    lessonId: 'lesson-long',
    studentName: person.name,
    level: 'A1',
    attendance: 'student-absent',
    content: longText,
    reason: longText,
    homework: null,
    courseProgress: null,
    materialSnapshot: {
      id: 'material-long',
      title: 'B'.repeat(120),
      level: 'A1',
      content: longText,
      updatedAt: '2026-10-25T12:00:00Z',
    },
    createdAt: '2026-10-25T12:00:00Z',
    updatedAt: '2026-10-25T12:00:00Z',
    lesson: {
      id: 'lesson-long',
      studentId: person.id,
      date: '2026-10-26',
      hour: 10,
      createdAt: '2026-10-25T12:00:00Z',
    },
  }
  await page.route('**/api/lesson-records', (route) => route.fulfill({ json: [entry] }))
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  const card = page.locator('.history-card')
  await expect(card).toBeVisible()
  await card.getByText('Conteúdo do material utilizado').click()
  await expect(card.locator('.material-text')).toHaveText(longText)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const card = document.querySelector('.history-card')!.getBoundingClientRect()
          const date = document.querySelector('.history-date')!.getBoundingClientRect()
          const dateText = document.querySelector('.history-date strong')!.getBoundingClientRect()
          const reason = [...document.querySelectorAll('.history-content p')]
            .find((node) => node.textContent?.startsWith('Motivo:'))!
            .getBoundingClientRect()
          return (
            document.documentElement.scrollWidth <= innerWidth &&
            dateText.right <= date.right + 1 &&
            reason.right <= card.right + 1
          )
        }),
      )
      .toBe(true)
  }
  await expect(card.locator('.record-body')).toHaveText(longText)
})

test('teacher navigation follows the demo order and works with keyboard on desktop and mobile', async ({
  page,
}, testInfo) => {
  await mockServices(page)
  await page.route('**/api/agenda', (route) =>
    route.fulfill({ json: { students: [], lessons: [], series: [], blocks: [] } }),
  )
  await page.route('**/api/lesson-plans', (route) => route.fulfill({ json: [] }))
  await page.route('**/api/teacher/requests', (route) => route.fulfill({ json: [] }))
  await page.goto('/')
  await login(page)
  const nav = page.getByRole('navigation', { name: 'Área da professora' })
  await expect(nav.getByRole('button')).toHaveText([
    'Agenda',
    'Alunos',
    'Histórico',
    'Acervo',
    'Solicitações',
  ])
  await expect(nav.getByRole('button', { name: 'Alunos' })).toHaveAttribute('aria-current', 'page')
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const history = nav.getByRole('button', { name: 'Histórico' })
    await history.focus()
    await expect(history).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Histórico de aulas' })).toBeVisible()
    await expect(history).toHaveAttribute('aria-current', 'page')
    await expect(nav.getByRole('button', { name: 'Alunos' })).not.toHaveAttribute(
      'aria-current',
      'page',
    )
    await assertFits(page)
    await page.screenshot({
      path: testInfo.outputPath(width === 390 ? 'pilot-nav-mobile.png' : 'pilot-nav-desktop.png'),
      fullPage: true,
    })
    await nav.getByRole('button', { name: 'Acervo' }).click()
    await expect(page.getByRole('heading', { name: 'Seu acervo de materiais' })).toBeVisible()
    await nav.getByRole('button', { name: 'Solicitações' }).click()
    await expect(page.getByRole('heading', { name: 'Solicitações de horário' })).toBeVisible()
    await nav.getByRole('button', { name: 'Agenda' }).click()
    await expect(page.getByRole('heading', { name: 'Sua semana de aulas' })).toBeVisible()
    await nav.getByRole('button', { name: 'Alunos' }).click()
    await expect(page.getByRole('heading', { name: 'Seus alunos' })).toBeVisible()
  }
})

test('teacher sees a conflict and keeps the request pending', async ({ page }) => {
  await mockServices(page)
  const request = {
    id: 'request-1',
    studentId: person.id,
    studentName: person.name,
    kind: 'once',
    date: '2038-01-04',
    hour: 16,
    endDate: null,
    status: 'pending',
    createdAt: '2026-10-25T12:00:00Z',
    decidedAt: null,
    bookingId: null,
  }
  await page.route('**/api/teacher/requests**', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [request] })
    return route.fulfill({ status: 409, json: { title: 'Conflito: horário ocupado.' } })
  })
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: 'Solicitações', exact: true }).click()
  const card = page.getByRole('article', { name: 'Pedido de Aluno Exemplo' })
  await card.getByRole('button', { name: 'Aprovar pedido' }).click()
  await expect(card.getByRole('alert')).toContainText('Conflito')
  await expect(card).toContainText('Pendente')
  await page.reload()
  await page.getByRole('button', { name: 'Solicitações', exact: true }).click()
  await expect(page.getByRole('article', { name: 'Pedido de Aluno Exemplo' })).toContainText(
    'Pendente',
  )
})

test('request failure retains the period and hour for retry', async ({ page }) => {
  await mockServices(page)
  await page.route('**/api/student/requests', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] })
    return route.fulfill({ status: 409, json: { title: 'Horário indisponível' } })
  })
  await page.goto('/')
  await login(page, 'student')
  await page.getByRole('button', { name: 'Solicitações' }).click()
  await page.getByLabel('Tipo de pedido').selectOption('weekly')
  await page.getByLabel('Primeira aula').fill('2038-01-04')
  await page.getByLabel('Repetir até').fill('2038-02-01')
  await expect(page.getByLabel('Horário disponível').locator('option[value="10"]')).toHaveCount(1)
  await page.getByLabel('Horário disponível').selectOption('10')
  await page.getByRole('button', { name: 'Enviar pedido' }).click()
  await expect(page.getByRole('alert')).toContainText('Horário indisponível')
  await expect(page.getByLabel('Primeira aula')).toHaveValue('2038-01-04')
  await expect(page.getByLabel('Repetir até')).toHaveValue('2038-02-01')
  await expect(page.getByLabel('Horário disponível')).toHaveValue('10')
  await expect(page.getByText('Pedido enviado!', { exact: false })).toHaveCount(0)
})

test('failed async student creation preserves the form; success allows an invitation', async ({
  page,
}) => {
  const calls = await mockServices(page)
  let attempts = 0
  await page.route('**/api/students', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] })
    attempts++
    return route.fulfill(
      attempts === 1
        ? { status: 503, json: {} }
        : { json: { ...person, ...route.request().postDataJSON() } },
    )
  })
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: 'Novo aluno' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome do aluno').fill(person.name)
  await dialog.getByLabel('Nível').selectOption('A1')
  await dialog.getByRole('button', { name: 'Cadastrar aluno' }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.getByLabel('Nome do aluno')).toHaveValue(person.name)
  await expect(dialog.getByLabel('Sequência principal')).toHaveValue('')
  await dialog.getByRole('button', { name: 'Cadastrar aluno' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: person.name })).toBeVisible()
  expect(calls.invites).toBe(0)
  expect(attempts).toBe(2)
  await page.route('**/api/students/*/invitation', (route) => {
    calls.invites++
    return route.fulfill({
      json: {
        id: '33333333-3333-4333-8333-333333333333',
        studentId: person.id,
        email: 'student@example.test',
        status: 'sent',
        createdAt: '2026-10-25T12:00:00Z',
        updatedAt: '2026-10-25T12:00:00Z',
      },
    })
  })
  await page.getByRole('button', { name: 'Convidar aluno' }).click()
  await page.getByLabel('E-mail do aluno').fill('student@example.test')
  await page.getByRole('button', { name: 'Enviar convite' }).click()
  await expect(page.getByRole('status')).toContainText('Convite enviado.')
  await expect(page.getByRole('button', { name: 'Ver convite' })).toBeVisible()
  expect(calls.invites).toBe(1)
})

test('invitation failure shows review and never false success or automatic resend', async ({
  page,
}) => {
  await mockServices(page)
  const receipt = {
    id: '33333333-3333-4333-8333-333333333333',
    studentId: person.id,
    email: 'student@example.test',
    status: 'needs_review',
    createdAt: '2026-10-25T12:00:00Z',
    updatedAt: '2026-10-25T12:00:00Z',
  }
  let sends = 0
  await page.route('**/api/invitations', (route) => route.fulfill({ json: sends ? [receipt] : [] }))
  await page.route('**/api/students/*/invitation', (route) => {
    sends++
    return route.fulfill({
      status: 503,
      json: { title: 'Confira este convite antes de tentar novamente.' },
    })
  })
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: 'Convidar aluno' }).click()
  await page.getByLabel('E-mail do aluno').fill(receipt.email)
  await page.getByRole('button', { name: 'Enviar convite' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Conferir envio', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('alert')).toContainText('Confira este convite')
  await expect(dialog.getByRole('button', { name: 'Enviar convite' })).toHaveCount(0)
  await expect(page.getByText('Convite enviado.', { exact: false })).toHaveCount(0)
  expect(sends).toBe(1)
})

for (const mode of ['activate', 'recover']) {
  test(`${mode}: invalid link gives recovery; valid provider session sets the password`, async ({
    page,
  }) => {
    const calls = await mockServices(page)
    await page.goto(`/auth/${mode}#error=access_denied&error_description=PRIVATE_LINK_DETAIL`)
    await expect(page.getByText('Este link expirou', { exact: false })).toBeVisible()
    await expect(page.getByLabel('Nova senha')).toHaveCount(0)
    await expect(page.getByText('PRIVATE_LINK_DETAIL')).toHaveCount(0)
    const session = authSession(STUDENT)
    const fragment = new URLSearchParams({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_in: '3600',
      token_type: 'bearer',
      type: mode === 'recover' ? 'recovery' : 'invite',
    })
    await page.goto('about:blank')
    await page.goto(`http://127.0.0.1:4178/auth/${mode}#${fragment}`)
    await page.getByLabel('Nova senha').fill(PASSWORD)
    await page.getByLabel('Confirmar senha').fill('A different password')
    await page.getByRole('button', { name: 'Salvar senha e continuar' }).click()
    await expect(page.getByRole('alert')).toHaveText('As senhas precisam ser iguais.')
    await page.getByLabel('Confirmar senha').fill(PASSWORD)
    await page.getByRole('button', { name: 'Salvar senha e continuar' }).click()
    await expect(page.getByRole('region', { name: 'Área do aluno' })).toBeVisible()
    expect(calls.passwords).toEqual([PASSWORD])
    expect(new URL(page.url()).hash).toBe('')
  })
}

test('late teacher responses cannot appear after switching to a student', async ({ page }) => {
  await mockServices(page)
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/students', async (route) => {
    await pending
    await route
      .fulfill({ json: [{ ...person, name: 'Previous account private name' }] })
      .catch(() => {})
  })
  await page.goto('/')
  await login(page)
  await expect(page.getByText('Carregando alunos…')).toBeVisible()
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Entre no seu espaço' })).toBeVisible()
  await login(page, 'student')
  release()
  await expect(page.getByRole('region', { name: 'Área do aluno' })).toBeVisible()
  await expect(page.getByText('Previous account private name')).toHaveCount(0)
})

test('an API rejection refreshes the token once without discarding the form', async ({ page }) => {
  const calls = await mockServices(page)
  let attempts = 0
  await page.route('**/api/students', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: [] })
    attempts++
    return route.fulfill({ status: attempts === 1 ? 401 : 503, json: {} })
  })
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: 'Novo aluno' }).click()
  await page.getByLabel('Nome do aluno').fill('Retain this name')
  await page.getByLabel('Nível').selectOption('A2')
  await page.getByRole('button', { name: 'Cadastrar aluno' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByLabel('Nome do aluno')).toHaveValue('Retain this name')
  expect(attempts).toBe(2)
  expect(calls.refreshes).toBe(1)
})

test('failed signout hides protected data and provides a retry', async ({ page }) => {
  await mockServices(page)
  let attempts = 0
  await page.route('https://auth.nextage.test/auth/v1/logout*', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback()
    attempts++
    return route.fulfill(
      attempts === 1
        ? {
            status: 500,
            json: { msg: 'PRIVATE DETAIL' },
            headers: { 'Access-Control-Allow-Origin': '*' },
          }
        : { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } },
    )
  })
  await page.goto('/')
  await login(page)
  await expect(page.getByRole('heading', { name: person.name })).toBeVisible()
  await page.getByRole('button', { name: 'Sair', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Não foi possível encerrar')
  await expect(page.getByRole('heading', { name: person.name })).toHaveCount(0)
  await page.getByRole('button', { name: 'Tentar sair novamente' }).click()
  await expect(page.getByRole('heading', { name: 'Entre no seu espaço' })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('nextage-class:pilot-auth'))).toBeNull()
})

test('desktop and mobile access forms and student cards fit the screen', async ({
  page,
}, testInfo) => {
  await mockServices(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Entre no seu espaço' })).toBeVisible()
  await assertFits(page)
  await page.screenshot({ path: testInfo.outputPath('signin-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await assertFits(page)
  await page.screenshot({ path: testInfo.outputPath('signin-mobile.png'), fullPage: true })
  await login(page)
  await expect(page.getByRole('heading', { name: person.name })).toBeVisible()
  await assertFits(page)
  await page.getByRole('button', { name: 'Novo aluno' }).click()
  await assertFits(page)
  await page.screenshot({ path: testInfo.outputPath('student-form-mobile.png'), fullPage: true })
})

test('record conflict preserves the draft until an explicit confirmed reload', async ({ page }) => {
  await mockServices(page)
  const entry = {
    id: 'record-conflict',
    lessonId: 'lesson-conflict',
    revision: 1,
    studentName: person.name,
    level: 'A1',
    attendance: 'attended',
    content: 'Original',
    reason: '',
    homework: { description: 'Original homework', correctedAt: null },
    courseProgress: null,
    materialSnapshot: null,
    createdAt: person.createdAt,
    updatedAt: person.createdAt,
    lesson: {
      id: 'lesson-conflict',
      studentId: person.id,
      date: '2026-10-26',
      hour: 10,
      createdAt: person.createdAt,
    },
  }
  let posts = 0
  await page.route('**/api/lesson-records', (route) => {
    if (route.request().method() === 'POST') {
      posts++
      expect(route.request().postDataJSON().expectedRevision).toBe(1)
      return route.fulfill({ status: 409, json: { title: 'Registro alterado' } })
    }
    return route.fulfill({
      json: [posts ? { ...entry, revision: 2, content: 'Versão atual' } : entry],
    })
  })
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await page.getByRole('button', { name: /Editar registro de/ }).click()
  await page.getByLabel('Conteúdo trabalhado').fill('Meu rascunho')
  await page.getByLabel('Homework passado').fill('Minha tarefa')
  await page.getByRole('button', { name: 'Salvar registro' }).click()
  await expect(
    page.getByText('Este registro mudou em outra aba. Seu rascunho continua aqui.'),
  ).toBeVisible()
  await expect(page.getByLabel('Conteúdo trabalhado')).toHaveValue('Meu rascunho')
  await expect(page.getByLabel('Homework passado')).toHaveValue('Minha tarefa')
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.getByRole('button', { name: 'Recarregar versão mais recente' }).click()
  await expect(page.getByLabel('Conteúdo trabalhado')).toHaveValue('Meu rascunho')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Recarregar versão mais recente' }).click()
  await expect(page.getByLabel('Conteúdo trabalhado')).toHaveValue('Versão atual')
  expect(posts).toBe(1)
})

test('expired session is shown when a connected load receives two 401 responses', async ({ page }) => {
  const calls = await mockServices(page)
  let attempts = 0
  await page.route('**/api/students', (route) => {
    attempts++
    return route.fulfill({ status: 401, json: {} })
  })
  await page.goto('/')
  await login(page)
  await expect(page.getByRole('alert')).toHaveText('Sua sessão expirou. Entre novamente.')
  expect(attempts).toBe(2)
  expect(calls.refreshes).toBe(1)
})

test('agenda refresh preserves the selected week during success and failure', async ({ page }) => {
  await mockServices(page)
  let calls = 0
  let release!: () => void
  const pending = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/agenda', async (route) => {
    calls++
    if (calls === 2) await pending
    if (calls === 3) return route.fulfill({ status: 403, json: {} })
    return route.fulfill({ json: { students: [], lessons: [], series: [], blocks: [] } })
  })
  await page.route('**/api/lesson-plans', (route) => route.fulfill({ json: [] }))
  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: 'Agenda', exact: true }).click()
  const calendar = page.getByRole('region', { name: 'Agenda semanal' })
  await expect(calendar).toBeVisible()
  await page.getByRole('button', { name: 'Próxima semana' }).click()
  const week = await calendar.locator('h2').innerText()
  await page.getByRole('button', { name: 'Atualizar agenda' }).click()
  await expect.poll(() => calls).toBe(2)
  await expect(calendar.locator('h2')).toHaveText(week)
  release()
  await expect(page.getByRole('region', { name: 'Agenda da professora' })).toHaveAttribute('aria-busy', 'false')
  await expect(calendar.locator('h2')).toHaveText(week)
  await page.getByRole('button', { name: 'Atualizar agenda' }).click()
  await expect(page.getByRole('alert')).toHaveText('Seu acesso a esta ação não está liberado.')
  await expect(calendar.locator('h2')).toHaveText(week)
})

test('unrecorded past lessons queue opens TeacherRecordForm in 1 click and clears after saving', async ({
  page,
}) => {
  await mockServices(page)
  const pastLessons = [
    {
      id: 'lesson-past-1',
      studentId: person.id,
      date: '2026-10-05',
      hour: 9,
      createdAt: person.createdAt,
    },
    {
      id: 'lesson-past-2',
      studentId: person.id,
      date: '2026-10-12',
      hour: 14,
      createdAt: person.createdAt,
    },
  ]
  const savedRecords: Array<Record<string, unknown>> = []
  await page.route('**/api/agenda', (route) =>
    route.fulfill({
      json: {
        students: [
          {
            id: person.id,
            name: person.name,
            level: person.level,
            meetingUrl: person.meetingUrl,
            primaryBookId: null,
          },
        ],
        lessons: pastLessons,
        series: [],
        blocks: [],
      },
    }),
  )
  await page.route('**/api/lesson-plans', (route) => route.fulfill({ json: [] }))
  await page.route('**/api/lesson-records', (route) => {
    if (route.request().method() === 'POST') {
      const payload = route.request().postDataJSON() as {
        lessonId: string
        attendance: string
        content: string
        reason?: string
      }
      const lesson = pastLessons.find((item) => item.id === payload.lessonId)!
      savedRecords.push({
        id: `record-${payload.lessonId}`,
        lessonId: payload.lessonId,
        revision: 1,
        studentName: person.name,
        level: person.level,
        attendance: payload.attendance,
        content: payload.content,
        reason: payload.reason ?? '',
        homework: null,
        courseProgress: null,
        materialSnapshot: null,
        createdAt: person.createdAt,
        updatedAt: person.createdAt,
        lesson,
      })
      return route.fulfill({ json: savedRecords })
    }
    return route.fulfill({ json: savedRecords })
  })

  await page.goto('/')
  await login(page)
  await page.getByRole('button', { name: 'Agenda', exact: true }).click()

  const queue = page.getByRole('region', { name: 'Aulas aguardando registro' })
  await expect(queue).toBeVisible()
  await expect(queue.getByText('2 aulas encerradas sem lançamento')).toBeVisible()
  const items = queue.locator('.pending-record-item')
  await expect(items).toHaveCount(2)
  await expect(items.nth(0)).toContainText('14:00')
  await expect(items.nth(1)).toContainText('09:00')

  await items.nth(0).getByRole('button', { name: 'Lançar aula' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('14:00')
  await dialog.getByLabel('Conteúdo trabalhado').fill('Revisão de verbos')
  await dialog.getByRole('button', { name: 'Lançar aula' }).click()

  await expect(queue.getByText('1 aula encerrada sem lançamento')).toBeVisible()
  await expect(items).toHaveCount(1)
  await expect(items.nth(0)).toContainText('09:00')

  await items.nth(0).getByRole('button', { name: 'Lançar aula' }).click()
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('09:00')
  await dialog.getByLabel('Conteúdo trabalhado').fill('Conversação guiada')
  await dialog.getByRole('button', { name: 'Lançar aula' }).click()

  await expect(queue).toBeHidden()
})
