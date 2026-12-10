/**
 * @coral-xyz/anchor is CommonJS. Next's bundler exposes named exports, plain Node ESM (tsx scripts) does not,
 * so resolve the module once here and re-export what we use.
 */
import * as NS from "@coral-xyz/anchor";
import BNImpl from "bn.js";

type Mod = typeof NS;
const mod: Mod = ((NS as unknown as { default?: Mod }).default ?? NS) as Mod;

export const AnchorProvider = mod.AnchorProvider;
export const BorshCoder = mod.BorshCoder;
export const EventParser = mod.EventParser;
export const Program = mod.Program;
export const BN = BNImpl;
export type BN = BNImpl;
export type { Idl, Wallet } from "@coral-xyz/anchor";
export type Program<T extends NS.Idl = NS.Idl> = NS.Program<T>;
