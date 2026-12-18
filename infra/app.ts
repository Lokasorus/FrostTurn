import { App, DefaultStackSynthesizer } from 'aws-cdk-lib';
import { FrostTurnStack } from './stack';

const app = new App();
const consoleAssetBucket = app.node.tryGetContext('consoleAssetBucket');
const delivery = app.node.tryGetContext('delivery') ?? 'cloudfront';
if (delivery !== 'cloudfront' && delivery !== 'gateway') throw new Error('Use delivery=cloudfront or delivery=gateway.');
new FrostTurnStack(app, 'FrostTurn', {
  description: 'FrostTurn | Shared irrigation scheduling for Winter Hacks',
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'ap-south-1' },
  synthesizer: consoleAssetBucket ? new DefaultStackSynthesizer({
    fileAssetsBucketName: consoleAssetBucket,
    generateBootstrapVersionRule: false,
  }) : undefined,
  delivery,
});
