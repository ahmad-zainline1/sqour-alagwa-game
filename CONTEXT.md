# صقور الأجواء

An Arabic browser flight game where a pilot takes off, completes objectives across a side-scrolling world, and lands safely.

## Language

### Structure

**Stage (مرحلة)**:
One playable level, from takeoff on the departure runway to landing on the landing runway.
_Avoid_: Level. "Mission" is fine in code (`MissionConfig`), but say "Stage" in the UI and in conversation.

**Objective (مهمة)**:
One task inside a Stage that must be completed before landing counts as a win.
_Avoid_: Task, goal, checkpoint

**Region (منطقة)**:
A place on the World Map holding a group of consecutive, related Stages. Finishing a Region opens the Regions that follow it on the map; a Region can branch, so two Regions can be open at once. Inside a Region, Stages open one after another.
_Avoid_: Chapter (the old name), world, episode, zone

**World Map (خريطة العالم)**:
An illustrated, made-up world that shows every Region and its Stages along a flight path. It is not a real-world map.

**Difficulty (الصعوبة)**:
How hard a Stage is rated: easy (سهل), medium (متوسط), hard (صعب), or expert (خبير).

### Rescue

**Survivor (ناجٍ)**:
A person waiting at a Rescue Site to be carried to safety.
_Avoid_: Passenger, civilian, person

**Rescue Site (موقع إنقاذ)**:
A small airstrip or beach where Survivors wait. The plane lands there and stays stopped while they board.
_Avoid_: Pickup zone

**Capacity (السعة)**:
The most Survivors the plane can carry at one time.

**Hospital Strip (مهبط المستشفى)**:
A runway partway along the route where Survivors are dropped off so the plane can go back for more.

**Rescue Deadline (مهلة الإنقاذ)**:
A per-Stage countdown, used only in hard and expert Stages. If Survivors aren't rescued before it ends, the attempt fails.

**Predator (حيوان مفترس)**:
An animal that closes in on Survivors at a Rescue Site. If it reaches them before they have all boarded, they are caught (shown as a cartoon pounce, never gore) and the attempt fails.
_Avoid_: Enemy, monster

**Scare (إخافة)**:
A low pass over a Predator that drives it back for a few seconds. It doesn't remove the Predator.

**Life Raft Drop (إنزال قارب نجاة)**:
An Objective at sea where the pilot drops a raft to Survivors instead of landing to pick them up.

### Weather

**Storm Cell (خلية عاصفة)**:
An area of the sky with rain, turbulence, and possibly lightning.
_Avoid_: Weather zone

**Rain (أمطار)**:
Weather that lowers visibility and makes runways slippery.

**Turbulence (اضطراب)**:
Random jolts to the plane's pitch and altitude inside a Storm Cell.

**Lightning Strike (صاعقة)**:
A strike, warned by a flash beforehand, that stops the engine for a moment and makes the instruments flicker.

**Wind Zone (منطقة رياح)**:
An area that pushes the plane sideways or up/down, either mild (gust) or strong. It has no rain or lightning.
_Avoid_: Calling a Wind Zone a "storm". "Storm" always means a Storm Cell.

**Updraft (تيار صاعد)**:
A Wind Zone that only pushes upward, such as the hot air rising from lava.

**Ash Cloud (سحابة رماد)**:
An area of volcanic ash that lowers visibility the way Rain does, but without a slippery runway or lightning.

**Icy Runway (مدرج جليدي)**:
A runway where braking takes longer, even when there is no Rain.

### Scoring

**Rescue Bonus (مكافأة الإنقاذ)**:
Extra score for each Survivor carried to safety and for any time left on the Rescue Deadline.

### Coins and upgrades

**Coin (عملة)**:
The currency the pilot spends on Upgrades. Only single-player games earn Coins, apart from Coin Gifts.

**Coin Pickup (عملة طائرة)**:
A Coin floating along a Stage's route. It is only kept if that attempt wins the Stage, and each one can be kept only once.
_Avoid_: Collectible, token

**Stage Reward (مكافأة المرحلة)**:
Coins given for winning a Stage: a full amount the first time, a small amount on replays, and a bonus for beating your best stars.

**Upgrade (ترقية)**:
A permanent improvement to the plane, bought with Coins, with three levels. There are six: Engine, Fuel Tank, Landing Gear, Brakes, Cabin, Shielding. Every Stage can still be won without any.
_Avoid_: Power-up (a power-up is temporary; an Upgrade is not)

**Hangar (حظيرة الطائرات)**:
The screen where the pilot spends Coins on Upgrades.
_Avoid_: Shop, store

**Stock Plane (طائرة أساسية)**:
The plane with no Upgrades. Both players fly it in Race.

### Two-player

**Room (غرفة)**:
An online session for two players, joined with a 6-character Room Code or an invite link.

**Host (المضيف)**:
The player who created the Room. The Host picks the Stage (any Stage the Host has unlocked) and the Mode.
_Avoid_: Server, owner

**Guest (الضيف)**:
The player who joined someone else's Room.

**Mode (نمط اللعب)**:
How two players play a Stage together: Team or Race.

**Team (فريق واحد)**:
A Mode where both players share one list of Objectives and one pool of attempts. The Stage is won when every Objective is done and both planes have landed. Each player flies with their own Upgrades.
_Avoid_: Co-op, alliance

**Race (سباق)**:
A Mode where each player has their own copy of the Objectives. The first to finish them all and land safely wins. Both fly the Stock Plane.
_Avoid_: Versus, competition, PvP

**Respawn (إعادة الظهور)**:
In two-player games, a crashed plane comes back at the departure runway after a delay instead of ending the game.

**Nickname (الاسم المستعار)**:
The name shown above a player's plane to the other player. For a Registered Pilot it is always their Pilot Name.

### Dev team

**Player (لاعب)**:
Anyone playing the game in a browser, counted once per device and anonymous unless they register.
_Avoid_: User, visitor (a visit is one Session, not a person)

**Session (جلسة)**:
One continuous visit by a Player, from opening the game until leaving it.

**Feedback (رأي)**:
A star rating from a Player, with an optional short comment and the Stage it is about. Only Admins ever see it.
_Avoid_: Review, comment (a comment is only the text part)

**Admin (مشرف)**:
A member of the dev team who can open the Admin Dashboard. Admins are people, not a shared password.
_Avoid_: Moderator, owner

**Admin Dashboard (لوحة المشرف)**:
The hidden screen where Admins see statistics and Feedback and take admin actions. Nothing in the game links to it.

**Registered Pilot (طيار مسجّل)**:
A Player who has chosen a Pilot Name. Registering never asks for a real name.
_Avoid_: Account, member, user

**Pilot Name (اسم الطيار)**:
The unique nickname a Registered Pilot chose. It is shown everywhere their name appears, including two-player games.
_Avoid_: Username, real name

**Pilot Code (رمز الطيار)**:
A short code given at registration that brings a Registered Pilot's Pilot Name and waiting Coin Gifts to another device. It does not carry Stage progress; the save code does that.
_Avoid_: Password, login

**Coin Gift (هدية عملات)**:
Coins sent to one Registered Pilot, with a short message, received the next time they open the game online. It is counted once, even if the connection drops.

**Registration Reward (مكافأة التسجيل)**:
The Coin Gift every Player gets once, for becoming a Registered Pilot.
