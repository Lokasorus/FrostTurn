import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchGetCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { indexKey, isCurrent, OPERATOR_DATE_INDEX, type IndexKey, type PendingWrite, type PlanRecord, type ProfileRecord, type RecordValue, type Repository } from './repository';
import { traceAsync } from './telemetry';

function storedItem(pk: string, value: RecordValue) {
  return {
    pk, value,
    ...(value.expiresAt === undefined ? {} : { expiresAt: value.expiresAt }),
    ...indexKey(pk, value),
  };
}

function isConflict(error: unknown) {
  return error instanceof Error && error.name === 'ConditionalCheckFailedException';
}

export class DynamoRepository implements Repository {
  constructor(
    private readonly tableName: string,
    private readonly client = DynamoDBDocumentClient.from(new DynamoDBClient({})),
  ) {}

  async get(pk: string) {
    const { Item } = await traceAsync('dynamo', () => this.client.send(new GetCommand({ TableName: this.tableName, Key: { pk }, ConsistentRead: true })));
    const value = Item?.value as RecordValue | undefined;
    return value && isCurrent(value) ? value : null;
  }

  async create(pk: string, value: RecordValue) {
    try {
      await this.client.send(new PutCommand({ TableName: this.tableName, Item: storedItem(pk, value), ConditionExpression: 'attribute_not_exists(pk)' }));
      return true;
    } catch (error) {
      if (isConflict(error)) return false;
      throw error;
    }
  }

  async update(pk: string, version: number, value: PlanRecord) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName,
        Item: storedItem(pk, value),
        ConditionExpression: '#value.#plan.#version = :version AND (attribute_not_exists(#expires) OR #expires > :now)',
        ExpressionAttributeNames: { '#value': 'value', '#plan': 'plan', '#version': 'version', '#expires': 'expiresAt' },
        ExpressionAttributeValues: { ':version': version, ':now': Math.floor(Date.now() / 1000) },
      }));
      return true;
    } catch (error) {
      if (isConflict(error)) return false;
      throw error;
    }
  }

  async upcomingDates(operator: string, from: string, descending = false) {
    const { Items } = await traceAsync('dynamo', () => this.client.send(new QueryCommand({
      TableName: this.tableName, IndexName: OPERATOR_DATE_INDEX, Limit: 15,
      KeyConditionExpression: `#operator = :operator AND scheduledDate ${descending ? '<' : '>='} :from`,
      ScanIndexForward: !descending,
      ExpressionAttributeNames: { '#operator': 'operator' },
      ExpressionAttributeValues: { ':operator': operator, ':from': from },
      ProjectionExpression: 'scheduledDate',
    })));
    return (Items ?? []).map((item) => String(item.scheduledDate));
  }

  async indexed(group: string, prefix: string, cursor?: IndexKey, descending = false) {
    const { Items, LastEvaluatedKey } = await traceAsync('dynamo', () => this.client.send(new QueryCommand({
      TableName: this.tableName, IndexName: OPERATOR_DATE_INDEX, Limit: 20, ExclusiveStartKey: cursor,
      KeyConditionExpression: `#operator = :operator${prefix ? ' AND begins_with(scheduledDate, :prefix)' : ''}`,
      ExpressionAttributeNames: { '#operator': 'operator' },
      ExpressionAttributeValues: prefix ? { ':operator': group, ':prefix': prefix } : { ':operator': group },
      ScanIndexForward: !descending,
    })));
    const keys = Items as IndexKey[] | undefined;
    if (!keys?.length) return { records: [] };
    const response = await traceAsync('dynamo', () => this.client.send(new BatchGetCommand({
      RequestItems: { [this.tableName]: { Keys: keys.map(({ pk }) => ({ pk })), ConsistentRead: true } },
    })));
    if (response.UnprocessedKeys?.[this.tableName]?.Keys?.length) throw new Error('Index records could not be read.');
    const records = new Map((response.Responses?.[this.tableName] ?? []).map((item) => [item.pk, item.value as RecordValue]));
    return {
      records: keys.flatMap(({ pk }) => {
        const record = records.get(pk);
        const key = record && indexKey(pk, record);
        return record && key?.operator === group && key.scheduledDate.startsWith(prefix) && isCurrent(record) ? [record] : [];
      }),
      next: LastEvaluatedKey as IndexKey | undefined,
    };
  }

  async commit(writes: PendingWrite[]) {
    try {
      await traceAsync('dynamo', () => this.client.send(new TransactWriteCommand({
        TransactItems: writes.map(({ key, record, version, checkOnly }) => {
          const names: Record<string, string> = { '#expiry': 'expiresAt' };
          const values: Record<string, string | number> = { ':now': Math.floor(Date.now() / 1000) };
          let condition = 'attribute_not_exists(pk) OR #expiry <= :now';
          if (version !== undefined) {
            Object.assign(names, { '#value': 'value', '#version': 'version' });
            if (record.kind === 'plan') names['#plan'] = 'plan';
            values[':version'] = version;
            condition = `#value.${record.kind === 'plan' ? '#plan.' : ''}#version = :version AND (attribute_not_exists(#expiry) OR #expiry > :now)`;
          }
          if (checkOnly) return { ConditionCheck: { TableName: this.tableName, Key: { pk: key }, ConditionExpression: condition, ExpressionAttributeNames: names, ExpressionAttributeValues: values } };
          return { Put: {
            TableName: this.tableName, Item: storedItem(key, record),
            ConditionExpression: condition, ExpressionAttributeNames: names, ExpressionAttributeValues: values,
          } };
        }),
      })));
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'TransactionCanceledException' && 'CancellationReasons' in error) {
        const reasons = error.CancellationReasons as Array<{ Code?: string }>;
        if (reasons?.some(({ Code }) => Code === 'ConditionalCheckFailed' || Code === 'TransactionConflict')) return false;
      }
      throw error;
    }
  }

  async updateProfile(pk: string, version: number, value: ProfileRecord) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName, Item: storedItem(pk, value),
        ConditionExpression: '#value.#version = :version',
        ExpressionAttributeNames: { '#value': 'value', '#version': 'version' },
        ExpressionAttributeValues: { ':version': version },
      }));
      return true;
    } catch (error) {
      if (isConflict(error)) return false;
      throw error;
    }
  }
}
