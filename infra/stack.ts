import { Duration, Fn, RemovalPolicy, Stack, CfnOutput, CfnParameter, CfnCondition, type StackProps } from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as deployment from 'aws-cdk-lib/aws-s3-deployment';
import type { Construct } from 'constructs';
import { OPERATOR_DATE_INDEX } from '../server/repository';

interface FrostTurnProps extends StackProps {
  delivery: 'cloudfront' | 'gateway';
  enableAudio: boolean;
  enablePitr: boolean;
}

export class FrostTurnStack extends Stack {
  constructor(scope: Construct, id: string, props: FrostTurnProps) {
    super(scope, id, props);

    const table = new dynamodb.Table(this, 'Plans', {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      deletionProtection: true,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: props.enablePitr },
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
    });
    table.addGlobalSecondaryIndex({
      indexName: OPERATOR_DATE_INDEX,
      partitionKey: { name: 'operator', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'scheduledDate', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.KEYS_ONLY,
    });

    const apiLogs = new logs.LogGroup(this, 'ApiFunctionLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const handler = new NodejsFunction(this, 'SchedulerApi', {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: 'server/lambda.ts',
      handler: 'handler',
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(8),
      tracing: lambda.Tracing.ACTIVE,
      loggingFormat: lambda.LoggingFormat.JSON,
      logGroup: apiLogs,
      environment: { TABLE_NAME: table.tableName },
      bundling: { minify: true, target: 'node22', bundleAwsSDK: true },
    });
    table.grant(handler, 'dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:BatchGetItem', 'dynamodb:ConditionCheckItem');
    const capabilityKey = new kms.Key(this, 'CapabilityKey', { enableKeyRotation: true, removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE });
    handler.addEnvironment('CAPABILITY_KEY_ARN', capabilityKey.keyArn);
    handler.addToRolePolicy(new iam.PolicyStatement({ actions: ['kms:GenerateDataKey', 'kms:Decrypt'], resources: [capabilityKey.keyArn],
      conditions: { StringEquals: { 'kms:EncryptionContext:application': 'FrostTurn' } } }));
    handler.addToRolePolicy(new iam.PolicyStatement({ actions: ['dynamodb:Query'], resources: [`${table.tableArn}/index/${OPERATOR_DATE_INDEX}`] }));
    const audioBucket = props.enableAudio ? new s3.Bucket(this, 'AudioCache', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      lifecycleRules: [{ prefix: 'audio/', expiration: Duration.days(30) }],
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
    }) : undefined;
    handler.addEnvironment('AUDIO_ENABLED', String(props.enableAudio));
    if (audioBucket) {
      handler.addEnvironment('AUDIO_BUCKET', audioBucket.bucketName);
      handler.addEnvironment('AUDIO_ORIGIN', `https://${audioBucket.bucketRegionalDomainName}`);
      handler.addToRolePolicy(new iam.PolicyStatement({ actions: ['s3:GetObject', 's3:PutObject'], resources: [audioBucket.arnForObjects('audio/*')] }));
      handler.addToRolePolicy(new iam.PolicyStatement({ actions: ['s3:ListBucket'], resources: [audioBucket.bucketArn], conditions: { StringLike: { 's3:prefix': 'audio/*' } } }));
      handler.addToRolePolicy(new iam.PolicyStatement({ actions: ['polly:SynthesizeSpeech'], resources: ['*'], conditions: { StringEquals: { 'aws:RequestedRegion': this.region } } }));
    }

    const integration = new HttpLambdaIntegration('SchedulerIntegration', handler, { scopePermissionToRoute: false });
    const gateway = new apigateway.HttpApi(this, 'HttpApi');
    const routes = [
      ['/api/health', [apigateway.HttpMethod.GET]],
      ['/api/config', [apigateway.HttpMethod.GET]],
      ['/api/grower', [apigateway.HttpMethod.ANY]],
      ['/api/grower/audio', [apigateway.HttpMethod.ANY]],
      ['/api/grower/{token}/audio', [apigateway.HttpMethod.ANY]],
      ['/api/grower/poll', [apigateway.HttpMethod.GET]],
      ['/api/grower/action', [apigateway.HttpMethod.POST]],
      ['/api/grower/{token}/poll', [apigateway.HttpMethod.GET]],
      ['/api/grower/{token}/action', [apigateway.HttpMethod.POST]],
      ['/api/intake', [apigateway.HttpMethod.GET, apigateway.HttpMethod.POST]],
      ['/api/intake/{code}', [apigateway.HttpMethod.GET, apigateway.HttpMethod.POST]],
      ['/api/request-status', [apigateway.HttpMethod.GET, apigateway.HttpMethod.POST]],
      ['/api/request-status/{token}/poll', [apigateway.HttpMethod.GET]],
    ] as const;
    const routeResources = routes.flatMap(([path, methods]) => gateway.addRoutes({ path, methods: [...methods], integration }));
    for (const path of ['/', '/sample', '/g/{token}', '/r/{code}', '/request-status/{token}', '/index.html', '/assets/{file}', '/fonts/{file}', '/mustard-field.webp', '/sw.js', '/manifest.webmanifest', '/frostturn-icon.svg']) {
      routeResources.push(...gateway.addRoutes({ path, methods: [apigateway.HttpMethod.GET, apigateway.HttpMethod.HEAD], integration }));
    }

    const operators = new cognito.UserPool(this, 'Operators', {
      featurePlan: cognito.FeaturePlan.LITE,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: { email: { required: true, mutable: true } },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      passwordPolicy: { minLength: 12 },
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
    });
    const loginPrefix = new CfnParameter(this, 'OperatorLoginPrefix', {
      type: 'String', default: 'frostturn-auth-a833d2', description: 'Unique Cognito managed sign-in prefix in this AWS Region.',
    });
    const login = operators.addDomain('OperatorLogin', { cognitoDomain: { domainPrefix: loginPrefix.valueAsString } });
    const issuer = `https://cognito-idp.${this.region}.amazonaws.com/${operators.userPoolId}`;
    const authOrigins = [`https://cognito-idp.${this.region}.amazonaws.com`, login.baseUrl()];
    const accessLogs = new logs.LogGroup(this, 'HttpAccessLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const stage = gateway.defaultStage?.node.defaultChild as apigateway.CfnStage;
    stage.defaultRouteSettings = { throttlingRateLimit: 40, throttlingBurstLimit: 80 };
    // The route settings map is passed through as native CloudFormation properties.
    stage.routeSettings = {
      'POST /api/operator/share': { ThrottlingRateLimit: 4, ThrottlingBurstLimit: 8 },
      'ANY /api/grower/audio': { ThrottlingRateLimit: 3, ThrottlingBurstLimit: 6 },
      'ANY /api/grower/{token}/audio': { ThrottlingRateLimit: 2, ThrottlingBurstLimit: 4 },
      'POST /api/intake': { ThrottlingRateLimit: 4, ThrottlingBurstLimit: 12 },
      'POST /api/intake/{code}': { ThrottlingRateLimit: 4, ThrottlingBurstLimit: 12 },
      'POST /api/grower/action': { ThrottlingRateLimit: 4, ThrottlingBurstLimit: 12 },
      'POST /api/grower/{token}/action': { ThrottlingRateLimit: 4, ThrottlingBurstLimit: 12 },
      'GET /api/grower/poll': { ThrottlingRateLimit: 25, ThrottlingBurstLimit: 55 },
      'GET /api/grower/{token}/poll': { ThrottlingRateLimit: 25, ThrottlingBurstLimit: 55 },
      'GET /api/request-status': { ThrottlingRateLimit: 25, ThrottlingBurstLimit: 55 },
      'GET /api/request-status/{token}/poll': { ThrottlingRateLimit: 25, ThrottlingBurstLimit: 55 },
      'GET /api/operator/sync': { ThrottlingRateLimit: 20, ThrottlingBurstLimit: 40 },
    };
    stage.accessLogSettings = { destinationArn: accessLogs.logGroupArn, format: JSON.stringify({
      requestId: '$context.requestId', method: '$context.httpMethod', route: '$context.routeKey', status: '$context.status',
      responseLength: '$context.responseLength', integrationLatency: '$context.integration.latency',
    }) };

    const bucket = new s3.Bucket(this, 'Frontend', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });
    handler.addEnvironment('FRONTEND_BUCKET', bucket.bucketName);
    handler.addToRolePolicy(new iam.PolicyStatement({ actions: ['s3:GetObject'], resources: [bucket.arnForObjects('*')] }));

    const audioOrigin = audioBucket ? `https://${audioBucket.bucketRegionalDomainName}` : undefined;
    const edge = props.delivery === 'cloudfront' ? this.createDistribution(bucket, gateway, authOrigins, audioOrigin) : undefined;
    new deployment.BucketDeployment(this, 'UploadFrontend', {
      destinationBucket: bucket,
      sources: [deployment.Source.asset('dist')],
      prune: false,
      distribution: edge,
      distributionPaths: edge ? ['/', '/index.html', '/mustard-field.webp', '/fonts/*', '/sw.js', '/manifest.webmanifest'] : undefined,
    });

    new cloudwatch.Alarm(this, 'FunctionErrorAlarm', {
      metric: handler.metricErrors({ period: Duration.minutes(1) }),
      threshold: 5,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    new cloudwatch.Alarm(this, 'TableThrottleAlarm', {
      metric: table.metric('WriteThrottleEvents', { period: Duration.minutes(1), statistic: 'Sum' }),
      threshold: 5,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    const minute = Duration.minutes(1);
    const five = Duration.minutes(5);
    new cloudwatch.Alarm(this, 'HttpServerErrorAlarm', {
      metric: gateway.metricServerError({ period: minute, statistic: 'Sum' }),
      threshold: 5, evaluationPeriods: 1, treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    new cloudwatch.Alarm(this, 'FunctionThrottleAlarm', {
      metric: handler.metricThrottles({ period: minute, statistic: 'Sum' }),
      threshold: 5, evaluationPeriods: 1, treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    const metricNamespace = `FrostTurn/${this.stackName}`;
    const eventCounter = (name: string, pattern: string) => {
      new logs.MetricFilter(this, `${name}Filter`, {
        logGroup: apiLogs, metricNamespace, metricName: name, filterPattern: logs.FilterPattern.literal(pattern),
        metricValue: '1', defaultValue: 0,
      });
      return new cloudwatch.Metric({ namespace: metricNamespace, metricName: name, period: five, statistic: 'Sum' });
    };
    const conflicts = eventCounter('VersionConflict', '{ $.message.errorCode = "VERSION_CONFLICT" }');
    const audioHit = eventCounter('AudioCacheHit', '{ $.message.audioCacheHit = true }');
    const audioMiss = eventCounter('AudioCacheMiss', '{ $.message.audioCacheHit = false }');
    const dashboard = new cloudwatch.Dashboard(this, 'OperationsDashboard', { defaultInterval: Duration.hours(3) });
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({ title: 'HTTP request latency', width: 12, left: ['p50', 'p95', 'p99'].map((statistic) => gateway.metricLatency({ period: five, statistic, label: statistic })) }),
      new cloudwatch.GraphWidget({ title: 'HTTP errors and schedule conflicts', width: 12, left: [
        gateway.metricClientError({ period: five, statistic: 'Sum', label: 'HTTP 4xx' }),
        gateway.metricServerError({ period: five, statistic: 'Sum', label: 'HTTP 5xx' }), conflicts,
      ] }),
    );
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({ title: 'Lambda and DynamoDB throttles', width: 12, left: [
        handler.metricErrors({ period: five }), handler.metricThrottles({ period: five }), table.metric('WriteThrottleEvents', { period: five, statistic: 'Sum' }),
      ] }),
      new cloudwatch.GraphWidget({ title: 'DynamoDB capacity and Polly cache', width: 12, left: [
        table.metricConsumedReadCapacityUnits({ period: five, statistic: 'Sum' }), table.metricConsumedWriteCapacityUnits({ period: five, statistic: 'Sum' }),
      ], right: props.enableAudio ? [audioHit, audioMiss] : [] }),
    );

    const budgetEmail = new CfnParameter(this, 'BudgetEmail', {
      type: 'String', default: '', description: 'Optional email for account-wide AWS forecast and actual cost alerts.',
    });
    const emailProvided = new CfnCondition(this, 'HasBudgetEmail', {
      expression: Fn.conditionNot(Fn.conditionEquals(budgetEmail.valueAsString, '')),
    });
    const budget = new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: { budgetLimit: { amount: 15, unit: 'USD' }, budgetName: 'FrostTurn monthly account cost alert', budgetType: 'COST', timeUnit: 'MONTHLY' },
      notificationsWithSubscribers: [{
        notification: { comparisonOperator: 'GREATER_THAN', notificationType: 'ACTUAL', threshold: 80, thresholdType: 'PERCENTAGE' },
        subscribers: [{ address: budgetEmail.valueAsString, subscriptionType: 'EMAIL' }],
      }, {
        notification: { comparisonOperator: 'GREATER_THAN', notificationType: 'FORECASTED', threshold: 100, thresholdType: 'PERCENTAGE' },
        subscribers: [{ address: budgetEmail.valueAsString, subscriptionType: 'EMAIL' }],
      }],
    });
    budget.cfnOptions.condition = emailProvided;

    const website = gateway.apiEndpoint;
    const siteOrigins = edge ? [website, `https://${edge.distributionDomainName}`] : [website];
    const operatorClient = operators.addClient('OperatorWeb', {
      generateSecret: false,
      preventUserExistenceErrors: true,
      authFlows: { userSrp: true },
      accessTokenValidity: Duration.minutes(5),
      idTokenValidity: Duration.minutes(5),
      refreshTokenValidity: Duration.days(1),
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL],
        callbackUrls: siteOrigins.map((origin) => `${origin}/`),
        logoutUrls: siteOrigins.map((origin) => `${origin}/`),
      },
    });
    handler.addEnvironment('OPERATOR_POOL_ID', operators.userPoolId);
    handler.addEnvironment('OPERATOR_CLIENT_ID', operatorClient.userPoolClientId);
    handler.addEnvironment('OPERATOR_LOGIN', login.baseUrl());
    const operatorAuthorizer = new HttpJwtAuthorizer('OperatorAuthorizer', issuer, { jwtAudience: [operatorClient.userPoolClientId] });
    for (const [path, methods] of [
      ['/api/operator/plan', [apigateway.HttpMethod.GET, apigateway.HttpMethod.PUT, apigateway.HttpMethod.PATCH]],
      ['/api/operator/share', [apigateway.HttpMethod.GET, apigateway.HttpMethod.POST]],
      ['/api/operator/intake', [apigateway.HttpMethod.GET, apigateway.HttpMethod.POST]],
      ['/api/operator/inbox', [apigateway.HttpMethod.GET, apigateway.HttpMethod.POST]],
      ['/api/operator/sync', [apigateway.HttpMethod.GET]],
      ['/api/operator/dates', [apigateway.HttpMethod.GET]],
      ['/api/operator/profile', [apigateway.HttpMethod.GET, apigateway.HttpMethod.PUT]],
      ['/api/operator/pumps', [apigateway.HttpMethod.GET, apigateway.HttpMethod.POST, apigateway.HttpMethod.PATCH]],
      ['/api/operator/directory', [apigateway.HttpMethod.GET, apigateway.HttpMethod.POST, apigateway.HttpMethod.PATCH]],
      ['/api/operator/directory-import', [apigateway.HttpMethod.POST]],
      ['/api/operator/fairness', [apigateway.HttpMethod.GET]],
      ['/api/operator/audit', [apigateway.HttpMethod.GET]],
      ['/api/operator/notifications', [apigateway.HttpMethod.GET]],
    ] as const) {
      routeResources.push(...gateway.addRoutes({ path, methods: [...methods], integration, authorizer: operatorAuthorizer, authorizationScopes: ['aws.cognito.signin.user.admin'] }));
    }
    stage.node.addDependency(...routeResources);
    new CfnOutput(this, 'WebsiteUrl', { value: website });
    new CfnOutput(this, 'HealthUrl', { value: `${website}/api/health` });
    new CfnOutput(this, 'PlanTable', { value: table.tableName });
    if (edge) new CfnOutput(this, 'CloudFrontUrl', { value: `https://${edge.distributionDomainName}` });
  }

  private createDistribution(bucket: s3.Bucket, gateway: apigateway.HttpApi, authOrigins: string[], audioOrigin?: string) {
    const securityHeaders = new cloudfront.ResponseHeadersPolicy(this, 'FrontendHeaders', {
      securityHeadersBehavior: {
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.NO_REFERRER, override: true },
        strictTransportSecurity: { accessControlMaxAge: Duration.days(365), includeSubdomains: true, override: true },
        contentSecurityPolicy: {
          contentSecurityPolicy: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self' ${audioOrigin ?? ''}; worker-src 'self'; connect-src 'self' ${authOrigins.join(' ')}; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`,
          override: true,
        },
      },
    });
    const apiDomain = Fn.select(2, Fn.split('/', gateway.apiEndpoint));
    return new cloudfront.Distribution(this, 'Edge', {
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: securityHeaders,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        functionAssociations: [{
          eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
          function: new cloudfront.Function(this, 'SampleRoute', {
            code: cloudfront.FunctionCode.fromInline("function handler(event) { var r = event.request; if (r.uri === '/sample' || /^\\/(g|r|request-status)\\/[^/]+$/.test(r.uri)) r.uri = '/index.html'; return r; }"),
          }),
        }],
      },
      additionalBehaviors: {
        'api/*': {
          origin: new origins.HttpOrigin(apiDomain, { protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY }),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        },
      },
    });
  }
}
