import { App, DefaultStackSynthesizer } from 'aws-cdk-lib';
import { FrostTurnStack } from './stack';

const app = new App();
const consoleAssetBucket = app.node.tryGetContext('consoleAssetBucket');
const cloudFront = app.node.tryGetContext('enableCloudFront') ?? 'false';
if (![true, false, 'true', 'false'].includes(cloudFront)) throw new Error('Use enableCloudFront=true or enableCloudFront=false.');
const delivery = cloudFront === 'true' || cloudFront === true ? 'cloudfront' : 'gateway';
const audio = app.node.tryGetContext('enableAudio') ?? 'true';
if (![true, false, 'true', 'false'].includes(audio)) throw new Error('Use enableAudio=true or enableAudio=false.');
new FrostTurnStack(app, 'FrostTurn', {
  description: 'FrostTurn | Shared irrigation scheduling for Winter Hacks',
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'ap-south-1' },
  synthesizer: consoleAssetBucket ? new DefaultStackSynthesizer({
    fileAssetsBucketName: consoleAssetBucket,
    generateBootstrapVersionRule: false,
  }) : undefined,
  delivery,
  enableAudio: audio === 'true' || audio === true,
});
