// What the player asks for, by card or by key, on its way to the battle, and what is said and heard in answer.
// The battle decides whether it can be done.
import { UNITS, POWERS, BUILDS, named } from '../sim/units.ts';
import type { Game } from '../app/game.ts';
import type {
  BuildKey,
  Job,
  Point,
  Site,
  PowerKey,
  Squad,
  UnitKey,
  Village,
} from '../sim/types.ts';
import type { Deed, Verb } from './coach.ts';

export class Orders {
  g: Game;

  constructor(game: Game) {
    this.g = game;
  }
  train(type: UnitKey) {
    if (!this.g.playing) return;
    if (!this.g.hud.offers(type)) return;
    const why = this.g.world.train(this.g.you, type, this.g.hud.site());
    if (why) {
      this.g.hud.note(why);
      this.g.audio.sound('no');
    } else {
      const { sites } = this.g.hud,
        site = sites.now();
      if (!sites.seen(site))
        this.g.hud.note(`${UNITS[this.g.you][type].name} at the ${sites.name(site)}`);
      this.g.audio.sound('card');
      this.did('train');
    }
  }
  loop(type: UnitKey) {
    if (
      !this.g.playing ||
      !this.g.has('loop') ||
      !this.g.hud.offers(type) ||
      UNITS[this.g.you][type].one
    )
      return;
    const site = this.g.hud.site(),
      on = this.g.world.repeat(this.g.you, type, site.loop !== type, site),
      who = site.castle ? 'The castle' : `This ${named(BUILDS.workshop.name, this.g.you)}`;
    this.g.audio.sound(on ? 'ready' : 'card');
    this.g.hud.note(
      on
        ? `${who} will keep making ${UNITS[this.g.you][type].plural}`
        : `No more ${UNITS[this.g.you][type].plural} unless you ask`,
    );
    this.g.hud.refresh();
    if (on) this.did('repeat');
  }
  untrain(type: UnitKey) {
    const site = this.g.hud.site(),
      job = site.queue.findLast((q) => q.type === type);
    if (job) this.cancel(site, job);
  }
  /** Takes a squad out of a queue. */
  cancel(site: Site, job: Job) {
    const { world, you, hud, audio } = this.g,
      i = site.queue.indexOf(job);
    if (!this.g.playing || i < 0) return;
    world.cancel(you, site, i);
    // A loop would start the same one again at once.
    const looped = site.loop === job.type && !site.queue.length;
    if (looped) world.repeat(you, job.type, false, site);
    audio.sound('card');
    hud.note(looped ? 'Loop stopped. Sugar returned.' : 'Put back in the box. Sugar returned.');
    hud.refresh();
  }
  build(v: Village, what: BuildKey) {
    const why = this.g.world.build(this.g.you, v.id, what);
    if (why) {
      this.g.hud.note(why);
      this.g.audio.sound('no');
    } else {
      this.g.audio.sound('built');
      this.did('build');
    }
  }
  arm(key: PowerKey) {
    if (!this.g.playing || !this.g.has('magic') || !this.g.world.spells) return;
    const P = POWERS.find((p) => p.key === key)!,
      S = this.g.world.sides[this.g.you];
    if (this.g.controls.aiming !== key && S.candles < P.cost) {
      this.g.hud.note(`${named(P.name, this.g.you)} needs ${P.cost} candles`);
      this.g.audio.sound('no');
      return;
    }
    this.g.controls.aim(key);
    this.g.audio.sound('pick');
  }
  cast(key: PowerKey, x: number, z: number) {
    const why = this.g.world.cast(this.g.you, key, x, z);
    if (why) {
      this.g.hud.note(why);
      this.g.audio.sound('no');
      return;
    }
    this.g.controls.aim(null);
    this.did('cast');
  }
  rally(home: Site, [x, z]: Point) {
    if (!this.g.world.board.tileAt(x, z)) return;
    home.rally = this.g.world.board.settle(x, z);
    this.g.stage.ping(x, z, 'go');
    this.g.audio.sound('order');
    this.g.hud.note('New squads will gather there');
  }
  say(what: Verb | 'pick', squad?: Squad) {
    this.g.audio.sound(
      what === 'pick' ? 'pick' : what === 'attack' ? 'attack' : what === 'take' ? 'take' : 'order',
    );
    if (what === 'pick' && squad?.side === 1) this.g.audio.sound('squeak', 1, 0);
  }
  did(what: Deed) {
    this.g.coach.did(what);
  }
}
