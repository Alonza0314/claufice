# DefaultApi

All URIs are relative to *http://localhost*

|Method | HTTP request | Description|
|------------- | ------------- | -------------|
|[**chatSocket**](#chatsocket) | **GET** /api/employees/{id}/chat | Chat feed (WebSocket)|
|[**createEmployee**](#createemployee) | **POST** /api/employees | Hire an employee|
|[**getEmployee**](#getemployee) | **GET** /api/employees/{id} | One employee|
|[**getMe**](#getme) | **GET** /api/me | The signed-in account|
|[**listEmployees**](#listemployees) | **GET** /api/employees | List employees|
|[**login**](#login) | **POST** /api/login | Login|
|[**logout**](#logout) | **POST** /api/logout | Logout|
|[**refreshSession**](#refreshsession) | **POST** /api/auth/refresh | Renew the session|
|[**sendMessage**](#sendmessage) | **POST** /api/employees/{id}/messages | Say something to the employee|
|[**startEmployee**](#startemployee) | **POST** /api/employees/{id}/start | Start work|
|[**terminalSocket**](#terminalsocket) | **GET** /api/employees/{id}/terminal | Web terminal (WebSocket)|

# **chatSocket**
> chatSocket()

Upgrades to a WebSocket that streams the conversation parsed from the transcript JSONL: `{\"type\":\"snapshot\",\"messages\":[...]}` first, then `append`, `reset` and `status` messages (see docs/claude-office/phase1.md; ChatMessage is the message shape). The Origin must be this site. Not for the generated client. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.chatSocket(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

void (empty response body)

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**101** | Switching Protocols |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **createEmployee**
> Employee createEmployee(createEmployeeRequest)

Creates the folder `<office.root>/<folder>` and the employee, then starts their claude session in tmux. The first start of a new folder asks whether to trust it: the user answers in the web terminal. 

### Example

```typescript
import {
    DefaultApi,
    Configuration,
    CreateEmployeeRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let createEmployeeRequest: CreateEmployeeRequest; //

const { status, data } = await apiInstance.createEmployee(
    createEmployeeRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **createEmployeeRequest** | **CreateEmployeeRequest**|  | |


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**201** | Created and started |  -  |
|**400** | Bad Request |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**409** | The folder or the employee already exists |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **getEmployee**
> Employee getEmployee()


### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.getEmployee(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**404** | No such employee |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **getMe**
> MeResponse getMe()

An example of a route behind the session (the auth middleware).

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.getMe();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**MeResponse**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **listEmployees**
> EmployeeList listEmployees()

Every employee, oldest first. `running` is asked from tmux on each call.

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.listEmployees();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**EmployeeList**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**401** | Not signed in, or the session expired |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **login**
> LoginResponse login(loginRequest)

Signs in and sets the session cookies (see the API description).

### Example

```typescript
import {
    DefaultApi,
    Configuration,
    LoginRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let loginRequest: LoginRequest; //

const { status, data } = await apiInstance.login(
    loginRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **loginRequest** | **LoginRequest**|  | |


### Return type

**LoginResponse**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | OK |  -  |
|**400** | Bad Request |  -  |
|**401** | Wrong username or password |  -  |
|**403** | Missing X-CSRF-Token header |  -  |
|**429** | Too many attempts: from this client IP (every attempt) or for this username (failed attempts). Retry-After says when to try again.  |  * Retry-After - Seconds to wait <br>  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **logout**
> logout()

Deletes this browser\'s session cookies. Needs no valid session. The tokens stay valid until they expire (nothing is stored server-side). 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.logout();
```

### Parameters
This endpoint does not have any parameters.


### Return type

void (empty response body)

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**204** | No Content |  -  |
|**403** | Missing X-CSRF-Token header |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **refreshSession**
> LoginResponse refreshSession()

Trades the refresh cookie for a new set of session cookies. The page calls it when a request answers 401, then retries that request once. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

const { status, data } = await apiInstance.refreshSession();
```

### Parameters
This endpoint does not have any parameters.


### Return type

**LoginResponse**

### Authorization

No authorization required

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | Renewed |  -  |
|**401** | No, an invalid or an expired refresh token (the cookies are deleted) |  -  |
|**403** | Missing or wrong X-CSRF-Token |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **sendMessage**
> MessageResponse sendMessage(sendMessageRequest)

Pastes the text into claude\'s input box (bracketed paste, so several lines stay one message) and presses Enter. The reply shows up on the chat WebSocket (`GET /api/employees/{id}/chat`). 

### Example

```typescript
import {
    DefaultApi,
    Configuration,
    SendMessageRequest
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)
let sendMessageRequest: SendMessageRequest; //

const { status, data } = await apiInstance.sendMessage(
    id,
    sendMessageRequest
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **sendMessageRequest** | **SendMessageRequest**|  | |
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**MessageResponse**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: application/json
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**202** | Sent to the session |  -  |
|**400** | Bad Request |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | Not running |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **startEmployee**
> Employee startEmployee()

Runs claude in the employee\'s tmux session: `--session-id` the first time, `--resume` with the current session ID afterwards. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.startEmployee(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

**Employee**

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**200** | Started |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | Already running |  -  |
|**500** | Internal Server Error |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

# **terminalSocket**
> terminalSocket()

Upgrades to a WebSocket attached to the employee\'s tmux session (see docs/claude-office/phase1.md). Server to browser: binary frames, raw terminal output. Browser to server: text frames, `{\"type\":\"input\",\"data\":\"...\"}` or `{\"type\":\"resize\",\"cols\":N,\"rows\":N}`. The Origin must be this site. Not for the generated client. 

### Example

```typescript
import {
    DefaultApi,
    Configuration
} from './api';

const configuration = new Configuration();
const apiInstance = new DefaultApi(configuration);

let id: string; //The employee\'s folder name (default to undefined)

const { status, data } = await apiInstance.terminalSocket(
    id
);
```

### Parameters

|Name | Type | Description  | Notes|
|------------- | ------------- | ------------- | -------------|
| **id** | [**string**] | The employee\&#39;s folder name | defaults to undefined|


### Return type

void (empty response body)

### Authorization

[cookieAuth](../README.md#cookieAuth)

### HTTP request headers

 - **Content-Type**: Not defined
 - **Accept**: application/json


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
|**101** | Switching Protocols |  -  |
|**401** | Not signed in, or the session expired |  -  |
|**403** | Missing or wrong X-CSRF-Token, or (WebSocket) a foreign Origin |  -  |
|**404** | No such employee |  -  |
|**409** | Not running |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to Model list]](../README.md#documentation-for-models) [[Back to README]](../README.md)

