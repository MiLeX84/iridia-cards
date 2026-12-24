import type { IridiaCard } from "../core/card";
import { IridiaButtons } from "./buttons";
import { IridiaFlow } from "./flow";
import { IridiaGlance } from "./glance";
import { IridiaGraph } from "./graph";
import { IridiaHouse } from "./house";
import { IridiaMedia } from "./media";
import { IridiaPanel } from "./panel";
import { IridiaPopup } from "./popup";
import { IridiaRings } from "./rings";
import { IridiaRooms } from "./rooms";
import { IridiaSlider } from "./slider";
import { IridiaTiles } from "./tiles";
import { IridiaWeather } from "./weather";
import { IridiaWind } from "./wind";

/** Every card, in the order they show in the card picker. */
export const CARDS = [
  IridiaGraph,
  IridiaSlider,
  IridiaTiles,
  IridiaButtons,
  IridiaRooms,
  IridiaGlance,
  IridiaFlow,
  IridiaHouse,
  IridiaRings,
  IridiaMedia,
  IridiaWeather,
  IridiaWind,
  IridiaPopup,
  IridiaPanel,
] as unknown as (typeof IridiaCard)[];
