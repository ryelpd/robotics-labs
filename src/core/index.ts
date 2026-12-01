// Entrypoint publik headless untuk simulator & katalog Lab Robotika.
export {
  SimulationSession,
  createSimulation,
  computeStepsDone,
  type SimConfig,
  type SimSnapshot,
  type SimStartResult,
} from './session';

export {
  gradeChallenge,
  challengeById,
  Tester,
  segments,
  type Submission,
  type GradeResult,
  type CriterionResult,
  type Sample,
} from './grade';

export { CHALLENGES, type Challenge, type Criterion } from '../lab/challenges';

export {
  CATALOG,
  PALETTE,
  CATEGORY_LABEL,
  LED_COLORS,
  SERVO_KINDS,
  UNO,
  ESP32,
  ESP32_TOP_PINS,
  ESP32_BOT_PINS,
  BB,
  isMcu,
  pinKey,
  findPin,
  pinsByLabel,
  type PartType,
  type Rail,
  type PinKind,
  type PinDef,
  type Category,
  type PartDef,
} from '../lab/catalog';

export {
  MISSIONS,
  missionById,
  type Mission,
  type MissionPart,
  type MissionWire,
} from '../lab/missions';

export {
  Board,
  Runtime,
  makeHost,
  NPINS,
  MAX_PINS,
  INPUT,
  OUTPUT,
  INPUT_PULLUP,
  PWM_PINS,
  ESP32_PINS,
  ESP32_INPUT_ONLY,
  ESP32_ADC_PINS,
  WL_IDLE_STATUS,
  WL_NO_SSID_AVAIL,
  WL_CONNECTED,
  WL_DISCONNECTED,
  WIFI_STA,
  WIFI_AP,
  WIFI_AP_STA,
  pinName,
  type BoardKind,
  type IO,
} from '../sim/arduino';

export {
  Circuit,
  buildNets,
  Ctx,
  type PartLike,
  type WireLike,
  type Net,
  type Nets,
  type Problems,
  type Src,
} from '../sim/circuit';

export { compile, Interp } from '../sim/interp';
export { SketchDebugger, type DebugStop, type DebugReason } from '../sim/debug';
export { debugView, formatVar, type DebugView, type DebugVar } from '../sim/debug-view';
export { SketchError } from '../sim/lexer';
export { RobotSim, ARENA, ROBOT_DIM } from '../sim/robot';
