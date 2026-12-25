// @ts-check
/// <reference lib="webworker" />

export const CACHE = "swerve-ui";
export const PATH = {
  ui: "/~swerve/",
  off: "/~swerve/off", // also ?exit on any url
  ping: "/~swerve/ping",
};

// forget the folder after this long without a request
export const IDLE_MS = 60 * 60 * 1000;
