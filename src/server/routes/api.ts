import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  CommunityStats,
  CompletePuzzleRequest,
  CompletePuzzleResponse,
  DailyStateResponse,
  LeaderboardEntry,
  PlayerCompletion,
  ShareCommentRequest,
  ShareCommentResponse,
} from '../../shared/api';
import { getDayNumber, getPreviousDayKey, getUtcDayKey } from '../../shared/puzzle';

type ErrorResponse = {
  status: 'error';
  message: string;
};

type UserProfile = {
  streak: number;
  bestStreak: number;
  totalSolved: number;
  lastSolvedDay: string;
};

export const api = new Hono();

async function getCommunityStats(dayKey: string): Promise<CommunityStats> {
  const [statsHash, topEntries] = await Promise.all([
    redis.hGetAll(`flux:stats:${dayKey}`),
    redis.zRange(`flux:lb:${dayKey}`, 0, 4, { by: 'rank' }),
  ]);

  const totalSolvers = Number(statsHash.totalSolvers ?? '0');
  const totalMoves = Number(statsHash.totalMoves ?? '0');
  const parSolvers = Number(statsHash.parSolvers ?? '0');

  const leaderboard: LeaderboardEntry[] = topEntries.map((entry, idx) => {
    const score = Number(entry.score);
    const moves = Math.floor(score / 10_000);
    const elapsedSec = Math.floor((score % 10_000) / 1);
    return {
      username: entry.member,
      moves,
      elapsedSec,
      rank: idx + 1,
    };
  });

  return {
    totalSolvers,
    averageMoves: totalSolvers > 0 ? Number((totalMoves / totalSolvers).toFixed(1)) : 0,
    parSolvers,
    leaderboard,
  };
}

async function getUserProfile(username: string): Promise<UserProfile> {
  const raw = await redis.hGetAll(`flux:user:${username}`);
  return {
    streak: Number(raw.streak ?? '0'),
    bestStreak: Number(raw.bestStreak ?? '0'),
    totalSolved: Number(raw.totalSolved ?? '0'),
    lastSolvedDay: raw.lastSolvedDay ?? '',
  };
}

function normalizeDayKey(input?: string | null): string {
  if (input && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  return getUtcDayKey();
}

api.get('/daily', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required in Devvit context' },
      400
    );
  }

  try {
    const dayKey = normalizeDayKey(c.req.query('dayKey'));
    const username = (await reddit.getCurrentUsername()) ?? 'guest';

    const [profile, solveRaw, sharedFlag, community] = await Promise.all([
      getUserProfile(username),
      redis.get(`flux:solve:${dayKey}:${username}`),
      redis.get(`flux:shared:${dayKey}:${username}`),
      getCommunityStats(dayKey),
    ]);

    let completion: PlayerCompletion | null = null;
    if (solveRaw) {
      try {
        completion = JSON.parse(solveRaw) as PlayerCompletion;
      } catch {
        completion = null;
      }
    }

    return c.json<DailyStateResponse>({
      type: 'daily_state',
      postId,
      username,
      dayKey,
      dayNumber: getDayNumber(dayKey),
      streak: profile.streak,
      bestStreak: profile.bestStreak,
      totalSolved: profile.totalSolved,
      completion,
      hasSharedComment: Boolean(sharedFlag),
      community,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to load daily state';
    return c.json<ErrorResponse>({ status: 'error', message: msg }, 500);
  }
});

api.post('/complete', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required in Devvit context' },
      400
    );
  }

  try {
    const body = await c.req.json<CompletePuzzleRequest>();
    const dayKey = normalizeDayKey(body.dayKey);
    const moves = Math.max(1, Math.min(500, Math.round(body.moves)));
    const par = Math.max(1, Math.round(body.par));
    const elapsedSec = Math.max(1, Math.min(7200, Math.round(body.elapsedSec)));
    const hintsUsed = Math.max(0, Math.min(25, Math.round(body.hintsUsed)));

    const username = (await reddit.getCurrentUsername()) ?? 'guest';
    const solveKey = `flux:solve:${dayKey}:${username}`;
    const existingRaw = await redis.get(solveKey);

    const profile = await getUserProfile(username);
    if (existingRaw) {
      const existing = JSON.parse(existingRaw) as PlayerCompletion;
      const community = await getCommunityStats(dayKey);
      return c.json<CompletePuzzleResponse>({
        type: 'complete_ok',
        completion: existing,
        streak: profile.streak,
        bestStreak: profile.bestStreak,
        totalSolved: profile.totalSolved,
        community,
      });
    }

    // Update streak based on previous UTC day
    const prevDay = getPreviousDayKey(dayKey);
    const nextStreak =
      profile.lastSolvedDay === prevDay
        ? profile.streak + 1
        : profile.lastSolvedDay === dayKey
          ? profile.streak
          : 1;
    const nextBestStreak = Math.max(profile.bestStreak, nextStreak);
    const nextTotalSolved = profile.totalSolved + 1;

    // Score prioritizes fewest moves (plus penalty for hints), then fastest time
    const compositeScore = (moves + hintsUsed * 2) * 10_000 + Math.min(9999, elapsedSec);

    await Promise.all([
      redis.hIncrBy(`flux:stats:${dayKey}`, 'totalSolvers', 1),
      redis.hIncrBy(`flux:stats:${dayKey}`, 'totalMoves', moves),
      moves <= par
        ? redis.hIncrBy(`flux:stats:${dayKey}`, 'parSolvers', 1)
        : Promise.resolve(0),
      redis.hIncrBy(`flux:hist:${dayKey}`, String(moves), 1),
      redis.zAdd(`flux:lb:${dayKey}`, { member: username, score: compositeScore }),
      redis.hSet(`flux:user:${username}`, {
        streak: String(nextStreak),
        bestStreak: String(nextBestStreak),
        totalSolved: String(nextTotalSolved),
        lastSolvedDay: dayKey,
      }),
    ]);

    const hist = await redis.hGetAll(`flux:hist:${dayKey}`);
    let totalCount = 0;
    let slowerOrEqualCount = 0;
    for (const [mStr, cntStr] of Object.entries(hist)) {
      const m = Number(mStr);
      const cnt = Number(cntStr);
      totalCount += cnt;
      if (m >= moves) slowerOrEqualCount += cnt;
    }

    const percentile =
      totalCount > 0 ? Math.max(1, Math.min(99, Math.round((slowerOrEqualCount / totalCount) * 100))) : 100;

    const completion: PlayerCompletion = {
      dayKey,
      moves,
      par,
      elapsedSec,
      hintsUsed,
      solvedAt: new Date().toISOString(),
      percentile,
    };

    await redis.set(solveKey, JSON.stringify(completion));
    const community = await getCommunityStats(dayKey);

    return c.json<CompletePuzzleResponse>({
      type: 'complete_ok',
      completion,
      streak: nextStreak,
      bestStreak: nextBestStreak,
      totalSolved: nextTotalSolved,
      community,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to save completion';
    return c.json<ErrorResponse>({ status: 'error', message: msg }, 500);
  }
});

api.post('/share-comment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required in Devvit context' },
      400
    );
  }

  try {
    const body = await c.req.json<ShareCommentRequest>();
    const dayKey = normalizeDayKey(body.dayKey);
    const username = (await reddit.getCurrentUsername()) ?? 'guest';
    const sharedKey = `flux:shared:${dayKey}:${username}`;

    const alreadyShared = await redis.get(sharedKey);
    if (alreadyShared) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'You already shared your grid for today!' },
        409
      );
    }

    const safeGrid = body.shareText.trim().slice(0, 600);
    const commentText = `**u/${username}** completed today's puzzle:\n\n\`\`\`\n${safeGrid}\n\`\`\``;

    const comment = await reddit.submitComment({
      id: postId,
      text: commentText,
      runAs: 'APP',
    });

    await redis.set(sharedKey, comment.id);

    return c.json<ShareCommentResponse>({
      type: 'share_ok',
      commentId: comment.id,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to post score comment';
    return c.json<ErrorResponse>({ status: 'error', message: msg }, 500);
  }
});
