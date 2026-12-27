import { describe, expect, it } from 'vitest'
import { unrecordedPastLessons } from './agenda'
import { createDemo } from './demo'
import { scheduleLesson } from './lessons'

const now = new Date('2026-10-23T15:00:00Z')
const input = { studentId: 'student-lara', date: '2026-10-23', hour: 7 }

describe('aulas pontuais', () => {
  it('agenda sem modificar o estado original', () => {
    const state = createDemo(now)
    const next = scheduleLesson(state, input, now)
    expect(next.lessons).toHaveLength(state.lessons.length + 1)
    expect(next.lessons.at(-1)).toMatchObject(input)
  })
  it('impede conflito entre alunos e preserva as aulas', () => {
    const state = createDemo(now)
    const before = structuredClone(state)
    expect(() => scheduleLesson(state, { ...input, hour: 10, studentId: 'student-sofia' })).toThrow(
      'ocupado por Lara Santos',
    )
    expect(state).toEqual(before)
  })
  it('aceita bloco seguinte após o intervalo e o último horário', () => {
    const state = createDemo(now)
    expect(scheduleLesson(state, { ...input, hour: 11 }).lessons.at(-1)?.hour).toBe(11)
    expect(
      scheduleLesson(state, { ...input, date: '2026-10-22', hour: 22 }).lessons.at(-1)?.hour,
    ).toBe(22)
  })
  it.each([
    { date: '2026-10-24' },
    { hour: 23 },
    { hour: 6 },
    { hour: 9.5 },
    { date: '2026-02-30' },
  ])('recusa grade inválida %j', (override) => {
    expect(() => scheduleLesson(createDemo(now), { ...input, ...override })).toThrow()
  })
  it('recusa aluno inexistente', () => {
    expect(() => scheduleLesson(createDemo(now), { ...input, studentId: 'missing' })).toThrow(
      'aluno cadastrado',
    )
  })
})

describe('unrecordedPastLessons', () => {
  it('lista aulas encerradas sem registro em ordem decrescente e ignora futuras, em andamento e registradas', () => {
    const referenceNow = new Date('2026-10-23T15:30:00Z') // 12:30 in America/Sao_Paulo (UTC-3)
    const state = {
      lessons: [
        {
          id: 'l-prev-week',
          studentId: 'student-lara',
          date: '2026-10-15',
          hour: 9,
          createdAt: '2026-10-01T12:00:00Z',
        },
        {
          id: 'l-yesterday-early',
          studentId: 'student-lara',
          date: '2026-10-22',
          hour: 8,
          createdAt: '2026-10-01T12:00:00Z',
        },
        {
          id: 'l-yesterday-late',
          studentId: 'student-sofia',
          date: '2026-10-22',
          hour: 14,
          createdAt: '2026-10-01T12:00:00Z',
        },
        {
          id: 'l-today-ended',
          studentId: 'student-lara',
          date: '2026-10-23',
          hour: 11,
          createdAt: '2026-10-01T12:00:00Z',
        },
        {
          id: 'l-today-in-progress',
          studentId: 'student-sofia',
          date: '2026-10-23',
          hour: 12,
          createdAt: '2026-10-01T12:00:00Z',
        },
        {
          id: 'l-future',
          studentId: 'student-lara',
          date: '2026-10-26',
          hour: 10,
          createdAt: '2026-10-01T12:00:00Z',
        },
        {
          id: 'l-recorded',
          studentId: 'student-sofia',
          date: '2026-10-21',
          hour: 10,
          createdAt: '2026-10-01T12:00:00Z',
        },
      ],
      series: [
        {
          id: 's1',
          studentId: 'student-lara',
          endDate: null,
          segments: [{ fromIndex: 0, date: '2026-10-12', hour: 16 }],
          createdAt: '2026-10-01T12:00:00Z',
        },
      ],
      records: [
        {
          id: 'r1',
          lessonId: 'l-recorded',
          studentId: 'student-sofia',
          studentName: 'Sofia',
          level: 'A2' as const,
          attendance: 'attended' as const,
          material: 'Unit 1',
          content: 'Reviewed.',
          reason: '',
          createdAt: '2026-10-21T14:00:00Z',
          updatedAt: '2026-10-21T14:00:00Z',
        },
        {
          id: 'r2',
          lessonId: 'weekly/s1/0',
          studentId: 'student-lara',
          studentName: 'Lara',
          level: 'A1' as const,
          attendance: 'attended' as const,
          material: 'Unit 1',
          content: 'Series lesson.',
          reason: '',
          createdAt: '2026-10-12T20:00:00Z',
          updatedAt: '2026-10-12T20:00:00Z',
        },
      ],
    }

    const result = unrecordedPastLessons(state, referenceNow)
    expect(result.map((lesson) => lesson.id)).toEqual([
      'l-today-ended',
      'l-yesterday-late',
      'l-yesterday-early',
      'weekly/s1/1',
      'l-prev-week',
    ])
  })
})
