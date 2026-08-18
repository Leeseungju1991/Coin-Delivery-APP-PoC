import { Order, Recommendation, Restaurant } from '@/types';

// ── 추천(추측) 엔진 ───────────────────────────────────────────
// "돈 대신 톡시코인으로 결제"하는 사용자에게 다음에 주문할 맛집을 추측한다.
// 별도 서버/ML 없이, 설명 가능한 가중치 기반 스코어링으로 구현했다.
//
//   score = w_rating   * (rating / 5)
//         + w_pop       * normalize(reviewCount)
//         + w_affinity  * (과거 주문한 카테고리면 1, 아니면 0)
//         + w_reorder   * (과거 주문한 가게면 1, 아니면 0)
//         + w_fast      * (배달 빠를수록 ↑)
//
// 가중치는 의도적으로 단순/투명하게 두어, 추천 사유(reason)를 함께 노출한다.

const WEIGHTS = {
  rating: 0.30,
  popularity: 0.20,
  affinity: 0.25, // 같은 카테고리 선호
  reorder: 0.15, // 재주문 유도
  fast: 0.10, // 빠른 배달
};

function normalizeReviews(count: number, maxCount: number): number {
  if (maxCount <= 0) return 0;
  return Math.min(1, count / maxCount);
}

function fastnessScore(etaMinutes: number): number {
  // 20분=1.0, 45분=0.0 사이 선형
  const s = (45 - etaMinutes) / (45 - 20);
  return Math.max(0, Math.min(1, s));
}

/**
 * 주문 이력을 바탕으로 음식점 추천 목록을 점수순으로 반환.
 * 이력이 없으면(콜드 스타트) 평점·인기·배달속도만으로 추천한다.
 */
export function recommendRestaurants(
  restaurants: Restaurant[],
  orders: Order[],
  limit = 5,
): Recommendation[] {
  const maxReviews = restaurants.reduce((m, r) => Math.max(m, r.reviewCount), 0);

  // 사용자 선호 카테고리 / 재주문 후보 집계
  const categoryCount = new Map<number, number>();
  const orderedRestaurantIds = new Set<string>();
  for (const o of orders) {
    orderedRestaurantIds.add(o.restaurantId);
    const r = restaurants.find((x) => x.id === o.restaurantId);
    if (r) categoryCount.set(r.categoryId, (categoryCount.get(r.categoryId) ?? 0) + 1);
  }
  const favoriteCategory = [...categoryCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const recs: Recommendation[] = restaurants.map((r) => {
    const ratingScore = r.rating / 5;
    const popScore = normalizeReviews(r.reviewCount, maxReviews);
    const affinity = favoriteCategory !== undefined && r.categoryId === favoriteCategory ? 1 : 0;
    const reorder = orderedRestaurantIds.has(r.id) ? 1 : 0;
    const fast = fastnessScore(r.etaMinutes);

    const score =
      WEIGHTS.rating * ratingScore +
      WEIGHTS.popularity * popScore +
      WEIGHTS.affinity * affinity +
      WEIGHTS.reorder * reorder +
      WEIGHTS.fast * fast;

    // 설명 가능한 사유: 가장 기여도 높은 요소를 안내
    let reason: string;
    if (reorder) reason = '다시 주문하기 좋아요';
    else if (affinity) reason = '평소 즐겨 찾는 카테고리';
    else if (r.rating >= 4.7) reason = `평점 ${r.rating.toFixed(1)} 인기 맛집`;
    else if (fast >= 0.7) reason = `빠른 배달 ${r.etaMinutes}분`;
    else reason = '많은 분들이 주문했어요';

    return { restaurant: r, score, reason };
  });

  return recs.sort((a, b) => b.score - a.score).slice(0, limit);
}
