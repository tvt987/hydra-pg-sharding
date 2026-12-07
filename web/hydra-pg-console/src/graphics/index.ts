export {
  AtelierSoftboxPMREM,
  ObsidianLabPMREM,
  ClinicalDaylightPMREM,
  type StudioPmremRig,
} from './proceduralPmrem';

export {
  DisposableRegistry,
  createItalianTravertinePbr,
  createArchitecturalConcretePbr,
  createBrushedMetalPbr,
  createOpticalBreadboardPbr,
  createCopperPcbPbr,
  type PbrTextureStack,
} from './proceduralPbrFoundry';

export {
  createSectionCutawayMaterial,
  updateSectionCutawayUniforms,
  createVolumetricFieldMaterial,
  updateVolumetricFieldUniforms,
} from './glslShaderLibrary';

export {
  createMvccBloatStrataMaterial,
  createPacketStreamBusMaterial,
  createAstrolabeHorizonDomeMaterial,
} from './hydraShaders';

export {
  detectRenderTier,
  isPostProcessingBypassed,
  createScratchPool,
  clampDeltaTime,
  dampFactor,
  dampValue,
  dampVector3,
  computeUnifiedHudClock,
  evaluateFiveRayHeroLineOfSight,
  inspectSceneTelemetry,
  publishStageMetrics,
  StudioStageRuntime,
  type RenderTier,
  type StageRenderMode,
  type TvtStageMetrics,
  type RenderTierProfile,
  type StageScratchPool,
  type StudioStageRuntimeOptions,
  type StageFrameCallback,
} from './studioStageRuntime';

export {
  projectWorldToViewport,
  HoverCalloutManager,
  type Vec3Tuple,
  type ProjectedPoint2D,
  type CalloutAnchor,
  type ProjectedCalloutPin,
} from './spatialToolsOverlay';

export {
  createLivingShardActors,
  type LivingShardActorsRig,
  type ShardTowerAnchor,
} from './livingShardActors';
