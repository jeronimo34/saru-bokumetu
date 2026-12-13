import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { separateAgents } from '../src/game/agentSeparation.ts'
import { agentCount } from '../src/game/data.ts'

const bounds = { minX: -60, maxX: 60, minZ: -60, maxZ: 60 }

test('clones and each drone type increase to five at level three', () => {
  assert.deepEqual([0, 1, 2, 3].map(agentCount), [0, 1, 2, 5])
})

test('overlapping agents separate gradually and preserve height', () => {
  const agents = Array.from({ length: 20 }, (_, i) => new Vector3(0, i % 2, 0))
  const moved = separateAgents(agents, 1 / 60, bounds)
  assert.equal(moved.size, 20)
  for (const [i, position] of agents.entries()) {
    assert.ok(Math.hypot(position.x, position.z) <= 0.050001)
    assert.equal(position.y, i % 2)
  }
  for (let frame = 0; frame < 600; frame++) separateAgents(agents, 1 / 60, bounds)
  for (let i = 0; i < agents.length; i++) for (let j = i + 1; j < agents.length; j++) {
    assert.ok(Math.hypot(agents[i].x - agents[j].x, agents[i].z - agents[j].z) > 1.99)
  }
})

test('separation stays inside the map at an edge', () => {
  const agents = Array.from({ length: 5 }, () => new Vector3(60, 0, 60))
  for (let frame = 0; frame < 600; frame++) separateAgents(agents, 1 / 60, bounds)
  for (const position of agents) {
    assert.ok(position.x <= bounds.maxX && position.x >= bounds.minX)
    assert.ok(position.z <= bounds.maxZ && position.z >= bounds.minZ)
  }
  for (let i = 0; i < agents.length; i++) for (let j = i + 1; j < agents.length; j++) {
    assert.ok(Math.hypot(agents[i].x - agents[j].x, agents[i].z - agents[j].z) > 1.95)
  }
})
