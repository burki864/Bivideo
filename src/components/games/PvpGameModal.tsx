import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Flashlight,
  RotateCcw,
  Shield,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import type { PvpInviteData, PvpParticipant, PvpTeamSide } from '../../types/database';
import { getPvpGameMeta } from './pvpCatalog';

interface PvpGameModalProps {
  invite: PvpInviteData | null;
  currentUserId: string;
  currentUsername: string;
  onClose: () => void;
}

const ARENA_W = 800;
const ARENA_H = 500;

interface WallRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SHOOTER_WALLS: WallRect[] = [
  { x: 180, y: 95, w: 32, h: 120 },
  { x: 588, y: 95, w: 32, h: 120 },
  { x: 180, y: 285, w: 32, h: 120 },
  { x: 588, y: 285, w: 32, h: 120 },
  { x: 365, y: 195, w: 70, h: 110 },
];

const HORROR_WALLS: WallRect[] = [
  { x: 130, y: 70, w: 28, h: 165 },
  { x: 130, y: 310, w: 28, h: 125 },
  { x: 280, y: 140, w: 155, h: 28 },
  { x: 280, y: 330, w: 155, h: 28 },
  { x: 495, y: 70, w: 28, h: 155 },
  { x: 495, y: 285, w: 28, h: 150 },
  { x: 640, y: 155, w: 28, h: 190 },
];

const ZOMBIE_WALLS: WallRect[] = [
  { x: 220, y: 140, w: 34, h: 80 },
  { x: 546, y: 140, w: 34, h: 80 },
  { x: 220, y: 280, w: 34, h: 80 },
  { x: 546, y: 280, w: 34, h: 80 },
];

interface PlayerEntity {
  id: string;
  username: string;
  team: PvpTeamSide;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  fireCooldown: number;
  dashCooldown: number;
  dashTimer: number;
  score: number;
  flashlightOn: boolean;
}

interface BulletEntity {
  id: number;
  ownerId: string;
  team: PvpTeamSide;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

interface EnemyEntity {
  id: number;
  kind: 'stalker' | 'runner' | 'brute';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  stunTimer: number;
}

interface PickupEntity {
  id: number;
  kind: 'medkit' | 'seal';
  x: number;
  y: number;
  active: boolean;
}

interface LaserOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

interface WorldSnapshot {
  players: PlayerEntity[];
  bullets: BulletEntity[];
  enemies: EnemyEntity[];
  pickups: PickupEntity[];
  orb: LaserOrb;
  scoreA: number;
  scoreB: number;
  coopWave: number;
  sealsCollected: number;
  sealsTarget: number;
  exitOpen: boolean;
  winnerText: string | null;
  tick: number;
}

interface PlayerInputPacket {
  userId: string;
  username: string;
  team: PvpTeamSide;
  moveX: number;
  moveY: number;
  angle: number;
  firing: boolean;
  dash: boolean;
  flashlightOn: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function circleRectResolve(
  cx: number,
  cy: number,
  r: number,
  rect: WallRect
): { x: number; y: number; hit: boolean } {
  const closestX = clamp(cx, rect.x, rect.x + rect.w);
  const closestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= r * r) {
    return { x: cx, y: cy, hit: false };
  }
  const dist = Math.sqrt(distSq) || 0.001;
  const overlap = r - dist;
  return {
    x: cx + (dx / dist) * overlap,
    y: cy + (dy / dist) * overlap,
    hit: true,
  };
}

function pointInWalls(px: number, py: number, r: number, walls: WallRect[]): boolean {
  for (const w of walls) {
    if (
      px + r > w.x &&
      px - r < w.x + w.w &&
      py + r > w.y &&
      py - r < w.y + w.h
    ) {
      return true;
    }
  }
  return false;
}

function spawnPointForTeam(team: PvpTeamSide, idx: number): { x: number; y: number } {
  if (team === 'A') {
    return { x: 75 + (idx % 2) * 35, y: 120 + ((idx * 120) % 280) };
  }
  if (team === 'B') {
    return { x: ARENA_W - 75 - (idx % 2) * 35, y: 120 + ((idx * 120) % 280) };
  }
  return { x: 65 + (idx % 3) * 35, y: 140 + ((idx * 100) % 240) };
}

function createInitialWorld(
  invite: PvpInviteData,
  extraOnlineUsers: Map<string, { username: string; team: PvpTeamSide }>
): WorldSnapshot {
  const roster = new Map<string, PvpParticipant>();
  for (const p of invite.participants) {
    roster.set(p.userId, p);
  }
  extraOnlineUsers.forEach((v, k) => {
    if (!roster.has(k)) {
      roster.set(k, { userId: k, username: v.username, team: v.team });
    }
  });

  const players: PlayerEntity[] = [];
  let idxA = 0;
  let idxB = 0;
  let idxC = 0;

  roster.forEach((part) => {
    const idx = part.team === 'A' ? idxA++ : part.team === 'B' ? idxB++ : idxC++;
    const sp = spawnPointForTeam(part.team, idx);
    players.push({
      id: part.userId,
      username: part.username,
      team: part.team,
      x: sp.x,
      y: sp.y,
      vx: 0,
      vy: 0,
      angle: part.team === 'B' ? Math.PI : 0,
      hp: 100,
      maxHp: 100,
      alive: true,
      respawnTimer: 0,
      fireCooldown: 0,
      dashCooldown: 0,
      dashTimer: 0,
      score: 0,
      flashlightOn: true,
    });
  });

  const pickups: PickupEntity[] = [];
  const enemies: EnemyEntity[] = [];

  if (invite.gameId === 'shooter') {
    pickups.push(
      { id: 1, kind: 'medkit', x: ARENA_W / 2, y: 75, active: true },
      { id: 2, kind: 'medkit', x: ARENA_W / 2, y: ARENA_H - 75, active: true }
    );
  } else if (invite.gameId === 'horror') {
    const sealCoords = [
      { x: 215, y: 80 },
      { x: 355, y: 245 },
      { x: 575, y: 110 },
      { x: 215, y: 420 },
      { x: 575, y: 410 },
    ];
    sealCoords.forEach((c, i) => {
      pickups.push({ id: i + 1, kind: 'seal', x: c.x, y: c.y, active: true });
    });
    enemies.push({
      id: 100,
      kind: 'stalker',
      x: ARENA_W - 100,
      y: ARENA_H / 2,
      hp: 999,
      maxHp: 999,
      speed: 108,
      radius: 20,
      stunTimer: 0,
    });
  } else if (invite.gameId === 'zombie') {
    pickups.push({ id: 1, kind: 'medkit', x: ARENA_W / 2, y: ARENA_H / 2, active: true });
    for (let i = 0; i < 4; i++) {
      enemies.push({
        id: 200 + i,
        kind: 'runner',
        x: i % 2 === 0 ? ARENA_W - 40 : 40,
        y: 60 + i * 110,
        hp: 45,
        maxHp: 45,
        speed: 82,
        radius: 14,
        stunTimer: 0,
      });
    }
  }

  return {
    players,
    bullets: [],
    enemies,
    pickups,
    orb: {
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      vx: 260,
      vy: 165,
      radius: 12,
    },
    scoreA: 0,
    scoreB: 0,
    coopWave: 1,
    sealsCollected: 0,
    sealsTarget: 5,
    exitOpen: false,
    winnerText: null,
    tick: 0,
  };
}

// ----------------------------------------------------------------------------
// TAKTİK 4'LÜ (CONNECT-4) YARDIMCILARI
// ----------------------------------------------------------------------------
const C4_ROWS = 6;
const C4_COLS = 7;

interface Connect4State {
  board: Array<Array<'A' | 'B' | null>>;
  turn: 'A' | 'B';
  winner: 'A' | 'B' | 'draw' | null;
  winCells: Array<[number, number]>;
}

function createEmptyC4(): Connect4State {
  return {
    board: Array.from({ length: C4_ROWS }, () => Array<'A' | 'B' | null>(C4_COLS).fill(null)),
    turn: 'A',
    winner: null,
    winCells: [],
  };
}

function findConnect4Win(board: Array<Array<'A' | 'B' | null>>): {
  winner: 'A' | 'B' | 'draw' | null;
  cells: Array<[number, number]>;
} {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      for (const [dr, dc] of dirs) {
        const line: Array<[number, number]> = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (
            nr >= 0 &&
            nr < C4_ROWS &&
            nc >= 0 &&
            nc < C4_COLS &&
            board[nr][nc] === cell
          ) {
            line.push([nr, nc]);
          } else {
            break;
          }
        }
        if (line.length === 4) {
          return { winner: cell, cells: line };
        }
      }
    }
  }
  const full = board[0].every((v) => v !== null);
  return { winner: full ? 'draw' : null, cells: [] };
}

export function PvpGameModal({
  invite,
  currentUserId,
  currentUsername,
  onClose,
}: PvpGameModalProps) {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [onlineIds, setOnlineIds] = useState<string[]>([currentUserId]);
  const [hudState, setHudState] = useState<{
    scoreA: number;
    scoreB: number;
    seals: number;
    sealsTarget: number;
    exitOpen: boolean;
    wave: number;
    myHp: number;
    winnerText: string | null;
    horrorDanger: boolean;
  }>({
    scoreA: 0,
    scoreB: 0,
    seals: 0,
    sealsTarget: 5,
    exitOpen: false,
    wave: 1,
    myHp: 100,
    winnerText: null,
    horrorDanger: false,
  });

  // Connect-4 state
  const [c4State, setC4State] = useState<Connect4State>(() => createEmptyC4());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shadowCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const myAssignedTeam = useMemo<PvpTeamSide>(() => {
    if (!invite) return 'A';
    const found = invite.participants.find((p) => p.userId === currentUserId);
    if (found) return found.team;
    const countA = invite.participants.filter((p) => p.team === 'A').length;
    const countB = invite.participants.filter((p) => p.team === 'B').length;
    const isCoop = invite.participants.some((p) => p.team === 'coop');
    if (isCoop) return 'coop';
    return countA <= countB ? 'A' : 'B';
  }, [invite, currentUserId]);

  const isHost = useMemo(() => {
    if (!invite) return true;
    const sorted = Array.from(new Set(onlineIds)).sort();
    if (onlineIds.includes(invite.creatorId)) {
      return currentUserId === invite.creatorId;
    }
    return sorted[0] === currentUserId;
  }, [invite, onlineIds, currentUserId]);

  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const playSfx = useCallback((kind: 'shoot' | 'hit' | 'pickup' | 'heart' | 'win') => {
    if (!soundRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      const now = ctx.currentTime;

      if (kind === 'shoot') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.08);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (kind === 'hit') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.11);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (kind === 'pickup') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(540, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.14);
      } else if (kind === 'heart') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(62, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.15);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now);
        osc.stop(now + 0.16);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(660, now + 0.1);
        osc.frequency.setValueAtTime(880, now + 0.2);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.35);
      }
    } catch {
      // Audio blocked
    }
  }, []);

  // Input refs for zero-lag 60fps reading
  const keysRef = useRef<Set<string>>(new Set());
  const touchMoveRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchActionRef = useRef<{ firing: boolean; dash: boolean }>({
    firing: false,
    dash: false,
  });
  const aimAngleRef = useRef<number>(myAssignedTeam === 'B' ? Math.PI : 0);
  const flashlightRef = useRef<boolean>(true);
  const remoteInputsRef = useRef<Map<string, PlayerInputPacket>>(new Map());
  const onlineExtrasRef = useRef<Map<string, { username: string; team: PvpTeamSide }>>(
    new Map()
  );
  const worldRef = useRef<WorldSnapshot | null>(null);
  const nextIdRef = useRef<number>(500);
  const lastHeartSfxRef = useRef<number>(0);

  // Realtime Channel Bağlantısı
  useEffect(() => {
    if (!invite) return;

    worldRef.current = createInitialWorld(invite, onlineExtrasRef.current);

    if (!supabase) return;
    const client = supabase;
    const channel = client.channel(`pvp-match-${invite.id}`, {
      config: {
        presence: { key: currentUserId },
        broadcast: { self: false },
      },
    });
    channelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{
          userId: string;
          username: string;
          team: PvpTeamSide;
        }>();
        const ids: string[] = [];
        Object.values(state).forEach((arr) => {
          arr.forEach((item) => {
            if (item.userId) {
              ids.push(item.userId);
              onlineExtrasRef.current.set(item.userId, {
                username: item.username,
                team: item.team,
              });
            }
          });
        });
        setOnlineIds(ids.length > 0 ? ids : [currentUserId]);
      })
      .on('broadcast', { event: 'pvp-input' }, ({ payload }) => {
        const pkt = payload as PlayerInputPacket;
        if (pkt?.userId) {
          remoteInputsRef.current.set(pkt.userId, pkt);
        }
      })
      .on('broadcast', { event: 'pvp-state' }, ({ payload }) => {
        if (isHostRef.current) return;
        const snap = payload as WorldSnapshot;
        if (snap && Array.isArray(snap.players)) {
          worldRef.current = snap;
        }
      })
      .on('broadcast', { event: 'pvp-reset' }, () => {
        if (invite.gameId === 'connect4') {
          setC4State(createEmptyC4());
        } else {
          worldRef.current = createInitialWorld(invite, onlineExtrasRef.current);
        }
      })
      .on('broadcast', { event: 'c4-move' }, ({ payload }) => {
        const move = payload as { col: number; team: 'A' | 'B' };
        if (typeof move?.col !== 'number') return;
        setC4State((prev) => {
          if (prev.winner || prev.turn !== move.team) return prev;
          const nextBoard = prev.board.map((row) => [...row]);
          let placed = false;
          for (let r = C4_ROWS - 1; r >= 0; r--) {
            if (nextBoard[r][move.col] === null) {
              nextBoard[r][move.col] = move.team;
              placed = true;
              break;
            }
          }
          if (!placed) return prev;
          const res = findConnect4Win(nextBoard);
          if (res.winner) playSfx('win');
          else playSfx('pickup');
          return {
            board: nextBoard,
            turn: move.team === 'A' ? 'B' : 'A',
            winner: res.winner,
            winCells: res.cells,
          };
        });
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            userId: currentUserId,
            username: currentUsername,
            team: myAssignedTeam,
          });
        }
      });

    return () => {
      client.removeChannel(channel);
      channelRef.current = null;
    };
  }, [invite, currentUserId, currentUsername, myAssignedTeam, playSfx]);

  const handleRestartMatch = () => {
    if (!invite) return;
    if (invite.gameId === 'connect4') {
      setC4State(createEmptyC4());
    } else {
      worldRef.current = createInitialWorld(invite, onlineExtrasRef.current);
    }
    channelRef.current?.send({
      type: 'broadcast',
      event: 'pvp-reset',
      payload: { by: currentUserId },
    });
  };

  // Klavye kontrolleri (Canvas oyunları için)
  useEffect(() => {
    if (!invite || invite.gameId === 'connect4') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      if (k === 'f') {
        flashlightRef.current = !flashlightRef.current;
      }
      keysRef.current.add(k);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [invite]);

  // Ana 60FPS Oyun Döngüsü (Canvas Oyunları)
  useEffect(() => {
    if (!invite || invite.gameId === 'connect4') return;

    if (!shadowCanvasRef.current) {
      const sc = document.createElement('canvas');
      sc.width = ARENA_W;
      sc.height = ARENA_H;
      shadowCanvasRef.current = sc;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let lastBroadcast = 0;
    let lastHudSync = 0;

    const walls: WallRect[] =
      invite.gameId === 'shooter'
        ? SHOOTER_WALLS
        : invite.gameId === 'horror'
        ? HORROR_WALLS
        : invite.gameId === 'zombie'
        ? ZOMBIE_WALLS
        : [];

    const stepSimulation = (dt: number, now: number) => {
      const world = worldRef.current;
      if (!world) return;

      // Local input calculation
      const keys = keysRef.current;
      let moveX = touchMoveRef.current.x;
      let moveY = touchMoveRef.current.y;
      if (keys.has('w') || keys.has('arrowup')) moveY -= 1;
      if (keys.has('s') || keys.has('arrowdown')) moveY += 1;
      if (keys.has('a') || keys.has('arrowleft')) moveX -= 1;
      if (keys.has('d') || keys.has('arrowright')) moveX += 1;

      const mag = Math.hypot(moveX, moveY);
      if (mag > 1) {
        moveX /= mag;
        moveY /= mag;
      }

      if (mag > 0.15 && !touchActionRef.current.firing) {
        // Klavye/joystick ile nişan alma fallback
        aimAngleRef.current = Math.atan2(moveY, moveX);
      }

      const firing = keys.has(' ') || touchActionRef.current.firing;
      const dash = keys.has('shift') || keys.has('e') || touchActionRef.current.dash;

      const localInput: PlayerInputPacket = {
        userId: currentUserId,
        username: currentUsername,
        team: myAssignedTeam,
        moveX,
        moveY,
        angle: aimAngleRef.current,
        firing,
        dash,
        flashlightOn: flashlightRef.current,
      };
      remoteInputsRef.current.set(currentUserId, localInput);

      // Broadcast input ~25Hz
      if (now - lastBroadcast > 40) {
        lastBroadcast = now;
        channelRef.current?.send({
          type: 'broadcast',
          event: 'pvp-input',
          payload: localInput,
        });

        if (isHostRef.current) {
          channelRef.current?.send({
            type: 'broadcast',
            event: 'pvp-state',
            payload: world,
          });
        }
      }

      // Non-host performs smooth local prediction for responsive feel while waiting for snapshot
      if (!isHostRef.current) {
        const me = world.players.find((p) => p.id === currentUserId);
        if (me && me.alive && !world.winnerText) {
          const spd = invite.gameId === 'horror' ? 165 : 215;
          me.x = clamp(me.x + moveX * spd * dt, 22, ARENA_W - 22);
          me.y = clamp(me.y + moveY * spd * dt, 22, ARENA_H - 22);
          me.angle = localInput.angle;
          me.flashlightOn = localInput.flashlightOn;
        }
        return;
      }

      if (world.winnerText) return;
      world.tick++;

      // Ensure online players exist in world
      onlineExtrasRef.current.forEach((info, uid) => {
        if (!world.players.some((p) => p.id === uid)) {
          const sp = spawnPointForTeam(info.team, world.players.length);
          world.players.push({
            id: uid,
            username: info.username,
            team: info.team,
            x: sp.x,
            y: sp.y,
            vx: 0,
            vy: 0,
            angle: 0,
            hp: 100,
            maxHp: 100,
            alive: true,
            respawnTimer: 0,
            fireCooldown: 0,
            dashCooldown: 0,
            dashTimer: 0,
            score: 0,
            flashlightOn: true,
          });
        }
      });

      // 1. Update Players
      for (let i = 0; i < world.players.length; i++) {
        const p = world.players[i];
        const inp = remoteInputsRef.current.get(p.id);

        if (!p.alive) {
          if (invite.gameId === 'shooter') {
            p.respawnTimer -= dt;
            if (p.respawnTimer <= 0) {
              const sp = spawnPointForTeam(p.team, i);
              p.x = sp.x;
              p.y = sp.y;
              p.hp = p.maxHp;
              p.alive = true;
            }
          } else if (invite.gameId === 'horror') {
            // Takım arkadaşı yakına gelirse canlandırır
            const rescuer = world.players.find(
              (other) =>
                other.id !== p.id &&
                other.alive &&
                (other.team === p.team || p.team === 'coop') &&
                Math.hypot(other.x - p.x, other.y - p.y) < 38
            );
            if (rescuer) {
              p.hp = Math.min(100, p.hp + 45 * dt);
              if (p.hp >= 60) {
                p.alive = true;
                playSfx('pickup');
              }
            }
          }
          continue;
        }

        p.fireCooldown = Math.max(0, p.fireCooldown - dt);
        p.dashCooldown = Math.max(0, p.dashCooldown - dt);
        p.dashTimer = Math.max(0, p.dashTimer - dt);

        if (inp) {
          p.angle = inp.angle;
          p.flashlightOn = inp.flashlightOn;

          if (inp.dash && p.dashCooldown <= 0) {
            p.dashTimer = 0.16;
            p.dashCooldown = 1.6;
          }

          let baseSpeed = invite.gameId === 'horror' ? 165 : invite.gameId === 'laser' ? 275 : 210;
          if (p.dashTimer > 0) baseSpeed *= 2.25;

          if (invite.gameId === 'laser') {
            // Lazer Sekmesi: Takım A sol yarıda, Takım B sağ yarıda hareket eder
            p.x += inp.moveX * baseSpeed * dt;
            p.y += inp.moveY * baseSpeed * dt;
            if (p.team === 'A') {
              p.x = clamp(p.x, 30, ARENA_W / 2 - 28);
            } else {
              p.x = clamp(p.x, ARENA_W / 2 + 28, ARENA_W - 30);
            }
            p.y = clamp(p.y, 28, ARENA_H - 28);
          } else {
            p.x = clamp(p.x + inp.moveX * baseSpeed * dt, 20, ARENA_W - 20);
            p.y = clamp(p.y + inp.moveY * baseSpeed * dt, 20, ARENA_H - 20);
            for (const w of walls) {
              const res = circleRectResolve(p.x, p.y, 16, w);
              p.x = res.x;
              p.y = res.y;
            }
          }

          // Ateş Etme (Shooter & Zombie & Horror Flare Pulse)
          if (inp.firing && p.fireCooldown <= 0) {
            if (invite.gameId === 'shooter' || invite.gameId === 'zombie') {
              p.fireCooldown = 0.22;
              const speed = 520;
              world.bullets.push({
                id: nextIdRef.current++,
                ownerId: p.id,
                team: p.team,
                x: p.x + Math.cos(p.angle) * 20,
                y: p.y + Math.sin(p.angle) * 20,
                vx: Math.cos(p.angle) * speed,
                vy: Math.sin(p.angle) * speed,
                life: 1.4,
                color: p.team === 'A' ? '#fb7185' : p.team === 'B' ? '#38bdf8' : '#34d399',
              });
              if (p.id === currentUserId) playSfx('shoot');
            } else if (invite.gameId === 'horror') {
              // Horror modunda Fener Şoku (Stalker'ı 1.5sn sersemletir)
              p.fireCooldown = 3.2;
              for (const en of world.enemies) {
                const dx = en.x - p.x;
                const dy = en.y - p.y;
                const dist = Math.hypot(dx, dy);
                if (dist < 190) {
                  en.stunTimer = 1.6;
                }
              }
              if (p.id === currentUserId) playSfx('shoot');
            }
          }
        }

        // Pickups
        for (const pk of world.pickups) {
          if (!pk.active) continue;
          if (Math.hypot(p.x - pk.x, p.y - pk.y) < 26) {
            if (pk.kind === 'medkit' && p.hp < p.maxHp) {
              pk.active = false;
              p.hp = Math.min(p.maxHp, p.hp + 40);
              playSfx('pickup');
              window.setTimeout(() => {
                pk.active = true;
              }, 8000);
            } else if (pk.kind === 'seal') {
              pk.active = false;
              world.sealsCollected++;
              p.score += 1;
              if (p.team === 'A') world.scoreA++;
              if (p.team === 'B') world.scoreB++;
              playSfx('pickup');
              if (world.sealsCollected >= world.sealsTarget) {
                world.exitOpen = true;
              }
            }
          }
        }

        // Horror Exit Check
        if (invite.gameId === 'horror' && world.exitOpen) {
          if (Math.hypot(p.x - (ARENA_W - 45), p.y - ARENA_H / 2) < 34) {
            world.winnerText =
              p.team === 'coop'
                ? 'Hayatta Kaldınız! Karanlıktan Kaçış Başarılı!'
                : p.team === 'A'
                ? 'Kırmızı Takım Çıkışa Ulaştı!'
                : 'Mavi Takım Çıkışa Ulaştı!';
            playSfx('win');
          }
        }
      }

      // 2. Update Bullets
      const survivingBullets: BulletEntity[] = [];
      for (const b of world.bullets) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (
          b.life <= 0 ||
          b.x < 6 ||
          b.x > ARENA_W - 6 ||
          b.y < 6 ||
          b.y > ARENA_H - 6 ||
          pointInWalls(b.x, b.y, 4, walls)
        ) {
          continue;
        }

        let hitSomething = false;

        // Player hit (Shooter PvP)
        if (invite.gameId === 'shooter') {
          for (const target of world.players) {
            if (!target.alive || target.id === b.ownerId || target.team === b.team) continue;
            if (Math.hypot(target.x - b.x, target.y - b.y) < 18) {
              target.hp -= 25;
              hitSomething = true;
              playSfx('hit');
              if (target.hp <= 0) {
                target.hp = 0;
                target.alive = false;
                target.respawnTimer = 2.6;
                const shooter = world.players.find((pl) => pl.id === b.ownerId);
                if (shooter) shooter.score++;
                if (b.team === 'A') world.scoreA++;
                else if (b.team === 'B') world.scoreB++;

                if (world.scoreA >= 7) {
                  world.winnerText = 'Kırmızı Takım Zaferi! (7 Skor)';
                  playSfx('win');
                } else if (world.scoreB >= 7) {
                  world.winnerText = 'Mavi Takım Zaferi! (7 Skor)';
                  playSfx('win');
                }
              }
              break;
            }
          }
        }

        // Zombie hit
        if (!hitSomething && invite.gameId === 'zombie') {
          for (const en of world.enemies) {
            if (en.hp <= 0) continue;
            if (Math.hypot(en.x - b.x, en.y - b.y) < en.radius + 5) {
              en.hp -= 25;
              hitSomething = true;
              if (en.hp <= 0) {
                const shooter = world.players.find((pl) => pl.id === b.ownerId);
                if (shooter) shooter.score += en.kind === 'brute' ? 3 : 1;
                if (b.team === 'A' || b.team === 'coop') world.scoreA += en.kind === 'brute' ? 3 : 1;
                else world.scoreB += en.kind === 'brute' ? 3 : 1;
              }
              break;
            }
          }
        }

        if (!hitSomething) survivingBullets.push(b);
      }
      world.bullets = survivingBullets;

      // 3. Horror & Zombie AI
      if (invite.gameId === 'horror' || invite.gameId === 'zombie') {
        world.enemies = world.enemies.filter((e) => e.hp > 0);

        if (invite.gameId === 'zombie' && world.enemies.length === 0) {
          world.coopWave++;
          const count = 3 + world.coopWave * 2;
          for (let i = 0; i < count; i++) {
            const isBrute = i === 0 && world.coopWave >= 2;
            const side = i % 4;
            const sx = side === 0 ? 25 : side === 1 ? ARENA_W - 25 : 80 + ((i * 150) % (ARENA_W - 160));
            const sy = side === 2 ? 25 : side === 3 ? ARENA_H - 25 : 70 + ((i * 110) % (ARENA_H - 140));
            world.enemies.push({
              id: nextIdRef.current++,
              kind: isBrute ? 'brute' : 'runner',
              x: sx,
              y: sy,
              hp: isBrute ? 120 + world.coopWave * 20 : 45 + world.coopWave * 8,
              maxHp: isBrute ? 120 + world.coopWave * 20 : 45 + world.coopWave * 8,
              speed: isBrute ? 68 : Math.min(135, 80 + world.coopWave * 6),
              radius: isBrute ? 20 : 14,
              stunTimer: 0,
            });
          }
        }

        const alivePlayers = world.players.filter((p) => p.alive);
        for (const en of world.enemies) {
          if (en.stunTimer > 0) {
            en.stunTimer -= dt;
            continue;
          }
          if (alivePlayers.length === 0) continue;

          // En yakın canlı oyuncuyu takip et
          let nearest = alivePlayers[0];
          let minD = Math.hypot(nearest.x - en.x, nearest.y - en.y);
          for (let i = 1; i < alivePlayers.length; i++) {
            const d = Math.hypot(alivePlayers[i].x - en.x, alivePlayers[i].y - en.y);
            if (d < minD) {
              minD = d;
              nearest = alivePlayers[i];
            }
          }

          const ang = Math.atan2(nearest.y - en.y, nearest.x - en.x);
          en.x = clamp(en.x + Math.cos(ang) * en.speed * dt, 18, ARENA_W - 18);
          en.y = clamp(en.y + Math.sin(ang) * en.speed * dt, 18, ARENA_H - 18);
          for (const w of walls) {
            const res = circleRectResolve(en.x, en.y, en.radius, w);
            en.x = res.x;
            en.y = res.y;
          }

          if (Math.hypot(nearest.x - en.x, nearest.y - en.y) < en.radius + 16) {
            nearest.hp -= (en.kind === 'stalker' ? 42 : 28) * dt;
            if (nearest.hp <= 0) {
              nearest.hp = 0;
              nearest.alive = false;
              playSfx('hit');
            }
          }
        }

        if (alivePlayers.length === 0 && world.players.length > 0) {
          world.winnerText =
            invite.gameId === 'horror'
              ? 'Gölge Avcı Tüm Ekibi Yakaladı!'
              : `Dalga ${world.coopWave} - Ekip Düştü! Toplam Skor: ${world.scoreA + world.scoreB}`;
        }
      }

      // 4. Laser Ricochet Physics
      if (invite.gameId === 'laser') {
        const orb = world.orb;
        orb.x += orb.vx * dt;
        orb.y += orb.vy * dt;

        if (orb.y - orb.radius < 12) {
          orb.y = 12 + orb.radius;
          orb.vy = Math.abs(orb.vy);
          playSfx('shoot');
        }
        if (orb.y + orb.radius > ARENA_H - 12) {
          orb.y = ARENA_H - 12 - orb.radius;
          orb.vy = -Math.abs(orb.vy);
          playSfx('shoot');
        }

        // Player Paddle Deflection
        for (const p of world.players) {
          const dx = orb.x - p.x;
          const dy = orb.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 22 + orb.radius) {
            const nx = dx / (dist || 1);
            const ny = dy / (dist || 1);
            const boost = p.dashTimer > 0 ? 1.25 : 1.04;
            const speed = Math.min(540, Math.hypot(orb.vx, orb.vy) * boost);
            orb.vx = nx * speed;
            orb.vy = ny * speed;
            orb.x = p.x + nx * (23 + orb.radius);
            orb.y = p.y + ny * (23 + orb.radius);
            playSfx('pickup');
          }
        }

        // Goals
        if (orb.x < 10) {
          world.scoreB++;
          playSfx('hit');
          orb.x = ARENA_W / 2;
          orb.y = ARENA_H / 2;
          orb.vx = 250;
          orb.vy = (Math.random() - 0.5) * 240;
          if (world.scoreB >= 5) {
            world.winnerText = 'Mavi Takım Kazandı! (5 Gol)';
            playSfx('win');
          }
        } else if (orb.x > ARENA_W - 10) {
          world.scoreA++;
          playSfx('hit');
          orb.x = ARENA_W / 2;
          orb.y = ARENA_H / 2;
          orb.vx = -250;
          orb.vy = (Math.random() - 0.5) * 240;
          if (world.scoreA >= 5) {
            world.winnerText = 'Kırmızı Takım Kazandı! (5 Gol)';
            playSfx('win');
          }
        }
      }
    };

    const renderScene = (now: number) => {
      const canvas = canvasRef.current;
      const world = worldRef.current;
      if (!canvas || !world) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Arkaplan
      ctx.fillStyle = invite.gameId === 'horror' ? '#050508' : '#090b12';
      ctx.fillRect(0, 0, ARENA_W, ARENA_H);

      // Izgara
      ctx.strokeStyle = invite.gameId === 'horror' ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= ARENA_W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, ARENA_H);
        ctx.stroke();
      }
      for (let y = 0; y <= ARENA_H; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(ARENA_W, y);
        ctx.stroke();
      }

      if (invite.gameId === 'laser') {
        // Orta çizgi & Kale çizgileri
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(ARENA_W / 2, 0);
        ctx.lineTo(ARENA_W / 2, ARENA_H);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(244,63,94,0.22)';
        ctx.fillRect(0, 0, 12, ARENA_H);
        ctx.fillStyle = 'rgba(56,189,248,0.22)';
        ctx.fillRect(ARENA_W - 12, 0, 12, ARENA_H);
      }

      // Duvarlar
      for (const w of walls) {
        ctx.fillStyle = invite.gameId === 'horror' ? '#171722' : '#181c2b';
        ctx.fillRect(w.x, w.y, w.w, w.h);
        ctx.strokeStyle = invite.gameId === 'horror' ? 'rgba(139,92,246,0.25)' : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(w.x, w.y, w.w, w.h);
      }

      // Horror Exit Kapısı
      if (invite.gameId === 'horror') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(ARENA_W - 45, ARENA_H / 2, 26, 0, Math.PI * 2);
        ctx.fillStyle = world.exitOpen ? 'rgba(16,185,129,0.25)' : 'rgba(244,63,94,0.12)';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = world.exitOpen ? '#10b981' : '#f43f5e';
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(world.exitOpen ? 'ÇIKIŞ AÇIK' : 'KİLİTLİ', ARENA_W - 45, ARENA_H / 2 + 3);
        ctx.restore();
      }

      // Pickups (Medkit / Seal)
      for (const pk of world.pickups) {
        if (!pk.active) continue;
        const pulse = Math.sin(now * 0.006) * 3;
        if (pk.kind === 'medkit') {
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(pk.x, pk.y, 11 + pulse * 0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(pk.x - 5, pk.y - 1.5, 10, 3);
          ctx.fillRect(pk.x - 1.5, pk.y - 5, 3, 10);
        } else {
          // Mühür Kristali
          ctx.fillStyle = '#22d3ee';
          ctx.beginPath();
          ctx.moveTo(pk.x, pk.y - 12 - pulse * 0.4);
          ctx.lineTo(pk.x + 9, pk.y);
          ctx.lineTo(pk.x, pk.y + 12 + pulse * 0.4);
          ctx.lineTo(pk.x - 9, pk.y);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Düşmanlar (Stalker / Zombiler)
      for (const en of world.enemies) {
        ctx.save();
        ctx.translate(en.x, en.y);
        if (en.kind === 'stalker') {
          ctx.fillStyle = en.stunTimer > 0 ? '#6366f1' : '#18050a';
          ctx.beginPath();
          ctx.arc(0, 0, en.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2;
          ctx.stroke();
          // Kırmızı Parlayan Gözler
          ctx.fillStyle = '#ff2e4c';
          ctx.beginPath();
          ctx.arc(-6, -4, 3.2, 0, Math.PI * 2);
          ctx.arc(6, -4, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = en.kind === 'brute' ? '#84cc16' : '#22c55e';
          ctx.beginPath();
          ctx.arc(0, 0, en.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#09090b';
          ctx.beginPath();
          ctx.arc(-4, -3, 2, 0, Math.PI * 2);
          ctx.arc(4, -3, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Mermiler
      for (const b of world.bullets) {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Lazer Diski
      if (invite.gameId === 'laser') {
        ctx.save();
        ctx.shadowBlur = 18;
        ctx.shadowColor = '#38bdf8';
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(world.orb.x, world.orb.y, world.orb.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Oyuncular
      for (const p of world.players) {
        const teamColor =
          p.team === 'A' ? '#f43f5e' : p.team === 'B' ? '#0ea5e9' : '#10b981';

        ctx.save();
        ctx.translate(p.x, p.y);

        if (!p.alive) {
          ctx.globalAlpha = 0.4;
          ctx.strokeStyle = teamColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 15, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            invite.gameId === 'horror' ? 'YARALI' : `${Math.ceil(p.respawnTimer)}s`,
            0,
            4
          );
          ctx.restore();
          continue;
        }

        // Nişan / Silah namlusu
        ctx.save();
        ctx.rotate(p.angle);
        ctx.fillStyle = '#e4e4e7';
        ctx.fillRect(10, -3, 14, 6);
        ctx.restore();

        // Gövde
        ctx.fillStyle = teamColor;
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();

        if (p.id === currentUserId) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        // Can barı & İsim
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(-18, -28, 36, 4);
        ctx.fillStyle = p.hp > 40 ? '#10b981' : '#f43f5e';
        ctx.fillRect(-18, -28, 36 * clamp(p.hp / p.maxHp, 0, 1), 4);

        ctx.fillStyle = '#f4f4f5';
        ctx.font = '600 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`@${p.username.slice(0, 12)}`, 0, 29);
        ctx.restore();
      }

      // Horror Karanlık & El Feneri Konisi Katmanı
      if (invite.gameId === 'horror' && shadowCanvasRef.current) {
        const sc = shadowCanvasRef.current;
        const sctx = sc.getContext('2d');
        if (sctx) {
          sctx.globalCompositeOperation = 'source-over';
          sctx.fillStyle = 'rgba(2, 2, 7, 0.94)';
          sctx.fillRect(0, 0, ARENA_W, ARENA_H);

          sctx.globalCompositeOperation = 'destination-out';
          for (const p of world.players) {
            if (!p.alive) continue;
            // Kişisel ortam ışığı
            const amb = sctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, 68);
            amb.addColorStop(0, 'rgba(0,0,0,1)');
            amb.addColorStop(1, 'rgba(0,0,0,0)');
            sctx.fillStyle = amb;
            sctx.beginPath();
            sctx.arc(p.x, p.y, 68, 0, Math.PI * 2);
            sctx.fill();

            // Yönlü El Feneri Konisi
            if (p.flashlightOn) {
              const len = 240;
              const spread = 0.44;
              const cone = sctx.createRadialGradient(p.x, p.y, 12, p.x, p.y, len);
              cone.addColorStop(0, 'rgba(0,0,0,0.96)');
              cone.addColorStop(0.7, 'rgba(0,0,0,0.65)');
              cone.addColorStop(1, 'rgba(0,0,0,0)');
              sctx.fillStyle = cone;
              sctx.beginPath();
              sctx.moveTo(p.x, p.y);
              sctx.arc(p.x, p.y, len, p.angle - spread, p.angle + spread);
              sctx.closePath();
              sctx.fill();
            }
          }

          ctx.drawImage(sc, 0, 0);

          // Stalker gözleri karanlıkta da hafif parlasın (korku gerilimi!)
          for (const en of world.enemies) {
            if (en.kind === 'stalker') {
              ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
              ctx.beginPath();
              ctx.arc(en.x - 5, en.y - 3, 2.6, 0, Math.PI * 2);
              ctx.arc(en.x + 5, en.y - 3, 2.6, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      // HUD Güncellemesi (12Hz yeterli, React re-render tasarrufu)
      if (now - lastHudSync > 85) {
        lastHudSync = now;
        const me = world.players.find((pl) => pl.id === currentUserId);
        let horrorDanger = false;
        if (invite.gameId === 'horror' && me && me.alive) {
          const stalker = world.enemies.find((e) => e.kind === 'stalker');
          if (stalker && Math.hypot(stalker.x - me.x, stalker.y - me.y) < 160) {
            horrorDanger = true;
            if (now - lastHeartSfxRef.current > 650) {
              lastHeartSfxRef.current = now;
              playSfx('heart');
            }
          }
        }
        setHudState({
          scoreA: world.scoreA,
          scoreB: world.scoreB,
          seals: world.sealsCollected,
          sealsTarget: world.sealsTarget,
          exitOpen: world.exitOpen,
          wave: world.coopWave,
          myHp: me ? Math.round(me.hp) : 0,
          winnerText: world.winnerText,
          horrorDanger,
        });
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      stepSimulation(dt, now);
      renderScene(now);
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [invite, currentUserId, currentUsername, myAssignedTeam, playSfx]);

  if (!invite) return null;

  const meta = getPvpGameMeta(invite.gameId);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const world = worldRef.current;
    if (!canvas || !world) return;
    const me = world.players.find((p) => p.id === currentUserId);
    if (!me) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = ARENA_W / rect.width;
    const scaleY = ARENA_H / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    aimAngleRef.current = Math.atan2(my - me.y, mx - me.x);
  };

  const handleC4Drop = (col: number) => {
    if (c4State.winner) return;
    const myTurnSide: 'A' | 'B' = myAssignedTeam === 'B' ? 'B' : 'A';
    if (c4State.turn !== myTurnSide) return;

    setC4State((prev) => {
      if (prev.winner || prev.turn !== myTurnSide) return prev;
      const nextBoard = prev.board.map((row) => [...row]);
      let placed = false;
      for (let r = C4_ROWS - 1; r >= 0; r--) {
        if (nextBoard[r][col] === null) {
          nextBoard[r][col] = myTurnSide;
          placed = true;
          break;
        }
      }
      if (!placed) return prev;
      const res = findConnect4Win(nextBoard);
      if (res.winner) playSfx('win');
      else playSfx('pickup');

      channelRef.current?.send({
        type: 'broadcast',
        event: 'c4-move',
        payload: { col, team: myTurnSide },
      });

      return {
        board: nextBoard,
        turn: myTurnSide === 'A' ? 'B' : 'A',
        winner: res.winner,
        winCells: res.cells,
      };
    });
  };

  const handleDpadPress = (dx: number, dy: number) => {
    touchMoveRef.current = { x: dx, y: dy };
  };

  const handleDpadRelease = () => {
    touchMoveRef.current = { x: 0, y: 0 };
  };

  const isCoopMode = invite.participants.some((p) => p.team === 'coop');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${meta.title} Canlı Oyun`}
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
    >
      <div
        className={`w-full max-w-4xl rounded-2xl border bg-zinc-950 text-white shadow-2xl overflow-hidden transition-colors ${
          hudState.horrorDanger
            ? 'border-rose-500 ring-2 ring-rose-500/40'
            : 'border-white/10'
        }`}
      >
        {/* Üst Arena Çubuğu */}
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 bg-zinc-900/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2.5 py-1 rounded-lg bg-rose-600/20 text-rose-400 text-[11px] font-semibold">
              {meta.badge}
            </span>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base truncate">
                {meta.title}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {invite.modeLabel} · {onlineIds.length} oyuncu bağlı
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRestartMatch}
              title="Maçı Sıfırla"
              className="px-3 py-1.5 rounded-xl border border-white/10 hover:bg-white/10 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Yeniden Başlat</span>
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-label={soundEnabled ? 'Sesi kapat' : 'Sesi aç'}
              className="p-2 rounded-xl border border-white/10 hover:bg-white/10 text-zinc-300"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Oyundan çık"
              className="p-2 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Skor & Durum HUD */}
        {invite.gameId !== 'connect4' && (
          <div className="px-4 py-2 bg-zinc-900/50 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
            {invite.gameId === 'horror' ? (
              <div className="flex items-center gap-4">
                <span className="font-mono font-semibold text-cyan-400">
                  Mühürler: {hudState.seals}/{hudState.sealsTarget}
                </span>
                <span
                  className={`font-semibold ${
                    hudState.exitOpen ? 'text-emerald-400' : 'text-zinc-400'
                  }`}
                >
                  {hudState.exitOpen
                    ? 'ÇIKIŞ AÇILDI! Sağ kapıya koş!'
                    : 'Karanlıkta mavi kristalleri topla'}
                </span>
              </div>
            ) : invite.gameId === 'zombie' && isCoopMode ? (
              <div className="flex items-center gap-4 font-mono">
                <span className="text-emerald-400 font-bold">Dalga {hudState.wave}</span>
                <span className="text-zinc-200">
                  Takım Skoru: {hudState.scoreA + hudState.scoreB}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-4 font-mono font-bold">
                <span className="text-rose-400">Kırmızı: {hudState.scoreA}</span>
                <span className="text-zinc-500">VS</span>
                <span className="text-sky-400">Mavi: {hudState.scoreB}</span>
              </div>
            )}

            <div className="flex items-center gap-3">
              <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                Can: <strong className="text-white font-mono">{hudState.myHp}</strong>
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                  myAssignedTeam === 'A'
                    ? 'bg-rose-600 text-white'
                    : myAssignedTeam === 'B'
                    ? 'bg-sky-600 text-white'
                    : 'bg-emerald-600 text-white'
                }`}
              >
                {myAssignedTeam === 'A'
                  ? 'Kırmızı Takım'
                  : myAssignedTeam === 'B'
                  ? 'Mavi Takım'
                  : 'Ortak Ekip'}
              </span>
            </div>
          </div>
        )}

        {/* Oyun Alanı */}
        {invite.gameId === 'connect4' ? (
          <div className="p-6 flex flex-col items-center gap-4 bg-zinc-950">
            <div className="flex items-center gap-3 text-sm font-semibold">
              {c4State.winner ? (
                <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-amber-500/20 text-amber-300">
                  <Trophy className="w-4 h-4" />
                  {c4State.winner === 'draw'
                    ? 'Berabere!'
                    : c4State.winner === 'A'
                    ? 'Kırmızı Takım Kazandı!'
                    : 'Mavi Takım Kazandı!'}
                </span>
              ) : (
                <span
                  className={`px-3 py-1 rounded-xl text-xs ${
                    c4State.turn === 'A'
                      ? 'bg-rose-500/20 text-rose-400'
                      : 'bg-sky-500/20 text-sky-400'
                  }`}
                >
                  Sıra: {c4State.turn === 'A' ? 'Kırmızı Takım' : 'Mavi Takım'}{' '}
                  {(myAssignedTeam === 'B' ? 'B' : 'A') === c4State.turn
                    ? '(Senin Hamlen!)'
                    : '(Rakip Bekleniyor)'}
                </span>
              )}
            </div>

            <div className="p-3 rounded-2xl bg-indigo-950/70 border border-indigo-500/30 shadow-xl">
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                {c4State.board.map((row, rIdx) =>
                  row.map((cell, cIdx) => {
                    const isWinCell = c4State.winCells.some(
                      ([wr, wc]) => wr === rIdx && wc === cIdx
                    );
                    return (
                      <button
                        key={`${rIdx}-${cIdx}`}
                        type="button"
                        onClick={() => handleC4Drop(cIdx)}
                        className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full border transition-all flex items-center justify-center ${
                          cell === 'A'
                            ? 'bg-rose-500 border-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.6)]'
                            : cell === 'B'
                            ? 'bg-sky-500 border-sky-300 shadow-[0_0_12px_rgba(14,165,233,0.6)]'
                            : 'bg-zinc-900 border-white/10 hover:border-white/35'
                        } ${isWinCell ? 'ring-4 ring-amber-400 scale-105' : ''}`}
                        aria-label={`Sütun ${cIdx + 1}`}
                      />
                    );
                  })
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="relative bg-black flex flex-col items-center">
            <canvas
              ref={canvasRef}
              width={ARENA_W}
              height={ARENA_H}
              onMouseMove={handleCanvasMouseMove}
              onMouseDown={() => {
                touchActionRef.current.firing = true;
              }}
              onMouseUp={() => {
                touchActionRef.current.firing = false;
              }}
              onMouseLeave={() => {
                touchActionRef.current.firing = false;
              }}
              className="w-full max-h-[62vh] aspect-[16/10] object-contain cursor-crosshair select-none touch-none"
            />

            {/* Kazanan / Bitiş Ekranı */}
            {hudState.winnerText && (
              <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-4 text-center">
                <Trophy className="w-12 h-12 text-amber-400 animate-bounce" />
                <p className="font-display font-bold text-xl sm:text-2xl text-white">
                  {hudState.winnerText}
                </p>
                <button
                  type="button"
                  onClick={handleRestartMatch}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Tekrar Oyna</span>
                </button>
              </div>
            )}

            {/* Mobil Dokunmatik Kontroller + Masaüstü İpucu */}
            <div className="w-full px-4 py-3 bg-zinc-900/90 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              {/* D-Pad */}
              <div className="grid grid-cols-3 gap-1 w-28 select-none">
                <div />
                <button
                  type="button"
                  onPointerDown={() => handleDpadPress(0, -1)}
                  onPointerUp={handleDpadRelease}
                  onPointerLeave={handleDpadRelease}
                  className="h-8 rounded-lg bg-zinc-800 active:bg-rose-600 text-xs font-bold"
                >
                  ▲
                </button>
                <div />
                <button
                  type="button"
                  onPointerDown={() => handleDpadPress(-1, 0)}
                  onPointerUp={handleDpadRelease}
                  onPointerLeave={handleDpadRelease}
                  className="h-8 rounded-lg bg-zinc-800 active:bg-rose-600 text-xs font-bold"
                >
                  ◀
                </button>
                <button
                  type="button"
                  onPointerDown={() => handleDpadPress(0, 1)}
                  onPointerUp={handleDpadRelease}
                  onPointerLeave={handleDpadRelease}
                  className="h-8 rounded-lg bg-zinc-800 active:bg-rose-600 text-xs font-bold"
                >
                  ▼
                </button>
                <button
                  type="button"
                  onPointerDown={() => handleDpadPress(1, 0)}
                  onPointerUp={handleDpadRelease}
                  onPointerLeave={handleDpadRelease}
                  className="h-8 rounded-lg bg-zinc-800 active:bg-rose-600 text-xs font-bold"
                >
                  ▶
                </button>
              </div>

              <div className="hidden md:flex items-center gap-2 text-[11px] text-zinc-400">
                <Users className="w-3.5 h-3.5" />
                <span>
                  Hareket: <strong className="text-zinc-200">WASD / Oklar</strong> · Nişan &amp; Ateş:{' '}
                  <strong className="text-zinc-200">Fare / Boşluk</strong> · Atıl:{' '}
                  <strong className="text-zinc-200">Shift</strong>
                  {invite.gameId === 'horror' && (
                    <>
                      {' '}
                      · Fener: <strong className="text-zinc-200">F</strong>
                    </>
                  )}
                </span>
              </div>

              {/* Aksiyon Butonları */}
              <div className="flex items-center gap-2">
                {invite.gameId === 'horror' && (
                  <button
                    type="button"
                    onClick={() => {
                      flashlightRef.current = !flashlightRef.current;
                    }}
                    className="px-3 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Flashlight className="w-4 h-4" />
                    <span>Fener</span>
                  </button>
                )}

                <button
                  type="button"
                  onPointerDown={() => {
                    touchActionRef.current.dash = true;
                  }}
                  onPointerUp={() => {
                    touchActionRef.current.dash = false;
                  }}
                  onPointerLeave={() => {
                    touchActionRef.current.dash = false;
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-600/25 active:bg-sky-600 text-sky-300 active:text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Zap className="w-4 h-4" />
                  <span>Atıl</span>
                </button>

                {invite.gameId !== 'laser' && (
                  <button
                    type="button"
                    onPointerDown={() => {
                      touchActionRef.current.firing = true;
                    }}
                    onPointerUp={() => {
                      touchActionRef.current.firing = false;
                    }}
                    onPointerLeave={() => {
                      touchActionRef.current.firing = false;
                    }}
                    className="px-4 py-2.5 rounded-xl bg-rose-600 active:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Crosshair className="w-4 h-4" />
                    <span>{invite.gameId === 'horror' ? 'Fener Şoku' : 'Ateş Et'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
