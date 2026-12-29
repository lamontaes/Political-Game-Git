/** Who in a meeting has something to say about how a vote came out (director/pages/spots.ts). */
import type { CoreState, PersonId } from "../core2/types";
import type { Together } from "../director/ledger";
import { pageAt } from "../director/pages/spots";
import type { meetingSceneView } from "./office";

type Scene = NonNullable<ReturnType<typeof meetingSceneView>>;
/** A meeting's items, each with who has something to say about how it came out. */
export function itemsWithTalk(
  core: CoreState,
  playerId: PersonId,
  at: Together,
  scene: Scene,
) {
  return scene.items.map((item) => ({
    ...item,
    talkAfter:
      item.takenUp && scene.seated
        ? scene.members
            .filter((member) => !member.you)
            .map((member) => member.key as PersonId)
            .filter((themId) => {
              const found = pageAt(
                {
                  core,
                  playerId,
                  themId,
                  at,
                  byPhone: false,
                  recordId: item.billId,
                },
                "after-vote",
              );
              return !!found && found !== "none";
            })
        : [],
  }));
}
