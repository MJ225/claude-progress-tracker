// Which rows, groups and folds the person opened or closed in this chat.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { IsOpen } from './draw'

export async function open($: EngineInterface, id: string, isOpen: boolean) {
  await update($, atom({ plugin: 'mj-look', key: 'open', id } as const, null), () => isOpen)
}

/** Ids whose open or closed state a drawing asks for, read ahead of it. */
export async function opened($: EngineInterface, ids: readonly string[]): Promise<IsOpen> {
  const known = new Map(await Promise.all(ids.map(async id => [id, await read($, atom({ plugin: 'mj-look', key: 'open', id } as const, null))] as const)))
  return (id, atFirst) => known.get(id) ?? atFirst
}
