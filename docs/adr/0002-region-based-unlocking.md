# Stages unlock by Region, worked out from the records

Until now, progress was one number (`unlockedMissionId`): every Stage up to it was open. The World Map adds a branch: The Savanna (stages 31–36) opens when The Archipelago (stages 7–12) is finished, and runs alongside Storm Valley, Ends of the Earth and Falcon Peak. One "highest stage" number can't describe two open paths. So a Stage is now open when the Stage before it in its Region is completed, or, for a Region's first Stage, when the Region it follows is finished. This is worked out from the saved `records` each time instead of being stored, so old saves keep their progress without a migration step. The Host in a two-player Room uses the same rule.

## Considered options

- Put The Savanna after stage 30 and keep the single number. Rejected: players would reach the Predator rescues only after the expert Stages.
- Renumber the stages so The Savanna sits right after The Archipelago. Rejected: records and checkpoints are keyed by Stage id, so existing saves would point at the wrong Stages.

## Consequences

- `unlockedMissionId` stays in the save only so an older version of the game can still read it. Nothing in this version decides what is unlocked from it.
- Stage ids no longer tell you the order Stages open in. Ask the Region.
