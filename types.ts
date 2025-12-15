import * as THREE from 'three';

export enum AppMode {
  TREE = 'TREE',
  SCATTER = 'SCATTER',
  FOCUS = 'FOCUS'
}

export interface AppState {
  mode: AppMode;
  focusIndex: number;
  focusTarget: THREE.Object3D | null;
  hand: {
    detected: boolean;
    x: number;
    y: number;
  };
  rotation: {
    x: number;
    y: number;
  };
}

export interface ParticleConfig {
  colors: {
    bg: number;
    champagneGold: number;
    deepGreen: number;
    accentRed: number;
  };
  particles: {
    count: number;
    dustCount: number;
    treeHeight: number;
    treeRadius: number;
  };
  camera: {
    z: number;
  };
}