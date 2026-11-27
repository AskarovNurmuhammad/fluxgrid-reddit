export type PlayerCompletion = {
  dayKey: string;
  moves: number;
  par: number;
  elapsedSec: number;
  hintsUsed: number;
  solvedAt: string;
  percentile: number;
};

export type LeaderboardEntry = {
  username: string;
  moves: number;
  elapsedSec: number;
  rank: number;
};

export type CommunityStats = {
  totalSolvers: number;
  averageMoves: number;
  parSolvers: number;
  leaderboard: LeaderboardEntry[];
};

export type DailyStateResponse = {
  type: 'daily_state';
  postId: string;
  username: string;
  dayKey: string;
  dayNumber: number;
  streak: number;
  bestStreak: number;
  totalSolved: number;
  completion: PlayerCompletion | null;
  hasSharedComment: boolean;
  community: CommunityStats;
};

export type CompletePuzzleRequest = {
  dayKey: string;
  moves: number;
  par: number;
  elapsedSec: number;
  hintsUsed: number;
};

export type CompletePuzzleResponse = {
  type: 'complete_ok';
  completion: PlayerCompletion;
  streak: number;
  bestStreak: number;
  totalSolved: number;
  community: CommunityStats;
};

export type ShareCommentRequest = {
  dayKey: string;
  shareText: string;
};

export type ShareCommentResponse = {
  type: 'share_ok';
  commentId: string;
};
