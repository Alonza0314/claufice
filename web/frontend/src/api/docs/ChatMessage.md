# ChatMessage

One bubble of the chat feed (sent on the chat WebSocket)

## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** |  | [default to undefined]
**role** | **string** |  | [default to undefined]
**kind** | **string** |  | [default to undefined]
**text** | **string** |  | [default to undefined]
**toolName** | **string** |  | [optional] [default to undefined]
**isError** | **boolean** |  | [optional] [default to undefined]
**timestamp** | **string** |  | [default to undefined]

## Example

```typescript
import { ChatMessage } from './api';

const instance: ChatMessage = {
    id,
    role,
    kind,
    text,
    toolName,
    isError,
    timestamp,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
